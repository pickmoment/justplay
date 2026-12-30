import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { Controller } from '../src/controller'

class Port {
  state = 'connected'
  onmidimessage: ((event: { data: Uint8Array }) => void) | null = null
  closes = 0

  constructor(
    readonly id: string,
    readonly name: string,
  ) {}

  send(...data: number[]) {
    this.onmidimessage?.({ data: Uint8Array.from(data) })
  }

  async close() {
    this.closes++
  }
}

class Access extends EventTarget {
  readonly inputs = new Map<string, Port>()

  attach(port: Port) {
    this.inputs.set(port.id, port)
    port.state = 'connected'
    this.dispatchEvent(new Event('statechange'))
  }

  remove(port: Port) {
    port.state = 'disconnected'
    this.dispatchEvent(new Event('statechange'))
  }
}

function mockAccess(t: TestContext, request: (options: MIDIOptions) => Promise<Access>) {
  const descriptor = Object.getOwnPropertyDescriptor(navigator, 'requestMIDIAccess')
  Object.defineProperty(navigator, 'requestMIDIAccess', { value: request, configurable: true })
  t.after(() => {
    if (descriptor) Object.defineProperty(navigator, 'requestMIDIAccess', descriptor)
    else Reflect.deleteProperty(navigator, 'requestMIDIAccess')
  })
}

function monitor() {
  const notes: { midi: number; velocity: number; releases: number }[] = []
  const devices: string[][] = []
  const controller = new Controller(
    (midi, velocity) => {
      const note = { midi, velocity, releases: 0 }
      notes.push(note)
      return () => {
        note.releases++
      }
    },
    (names) => {
      devices.push(names)
    },
  )
  return { controller, notes, devices }
}

test('MIDI Input requests no SysEx and handles live notes and channel-specific sustain', async (t) => {
  const access = new Access()
  const keyboard = new Port('a', 'Keyboard')
  const pads = new Port('b', 'Pads')
  access.attach(keyboard)
  access.attach(pads)
  mockAccess(t, async (options) => {
    assert.deepEqual(options, { sysex: false })
    return access
  })
  const { controller, notes, devices } = monitor()
  assert.equal(Controller.supported(), true)
  await controller.connect()
  assert.deepEqual(devices, [['Keyboard', 'Pads']])

  keyboard.send(0xb0, 64, 127)
  keyboard.send(0x90, 61, 64)
  keyboard.send(0x91, 61, 125)
  pads.send(0x90, 61, 100)
  keyboard.send(0x90, 61, 0)
  keyboard.send(0x81, 61, 0)
  pads.send(0x80, 61, 64)
  assert.deepEqual(
    notes.map((note) => note.releases),
    [0, 1, 1],
  )
  assert.equal(notes[0].velocity, 64 / 127)

  keyboard.send(0xb0, 64, 0)
  controller.releaseAll()
  assert.deepEqual(
    notes.map((note) => note.releases),
    [1, 1, 1],
  )
  controller.disconnect()
})

test('MIDI sustain lifts a physical key before releasing its sound', async (t) => {
  const access = new Access()
  const keyboard = new Port('a', 'Keyboard')
  access.attach(keyboard)
  mockAccess(t, async () => access)
  const events: string[] = []
  const controller = new Controller(
    () => {
      const release = () => {
        events.push('off')
      }
      release.lift = () => {
        events.push('lift')
      }
      return release
    },
    () => {},
  )
  await controller.connect()
  keyboard.send(0xb0, 64, 127)
  keyboard.send(0x90, 60, 100)
  keyboard.send(0x80, 60, 0)
  assert.deepEqual(events, ['lift'])
  keyboard.send(0xb0, 64, 0)
  assert.deepEqual(events, ['lift', 'off'])
  controller.disconnect()
})

test('MIDI retrigger, panic, and hot-unplug release each active voice once', async (t) => {
  const access = new Access()
  mockAccess(t, async () => access)
  const { controller, notes, devices } = monitor()
  await controller.connect()

  const keyboard = new Port('k', 'Keys')
  access.attach(keyboard)
  keyboard.send(0x90, 60, 110)
  keyboard.send(0x90, 60, 100)
  keyboard.send(0xb0, 64, 127)
  keyboard.send(0x80, 60, 0)
  keyboard.send(0xb0, 123, 0)
  assert.deepEqual(
    notes.map((note) => note.releases),
    [1, 1],
  )

  keyboard.send(0x90, 62, 100)
  access.remove(keyboard)
  keyboard.send(0x90, 64, 100)
  assert.deepEqual(devices, [[], ['Keys'], []])
  assert.deepEqual(
    notes.map((note) => note.releases),
    [1, 1, 1],
  )
  assert.equal(keyboard.closes, 1)
  controller.disconnect()
})

test('disconnect invalidates a pending device permission request', async (t) => {
  const access = new Access()
  const keyboard = new Port('k', 'Keys')
  access.attach(keyboard)
  let grant = (_: Access) => {}
  let requests = 0
  mockAccess(t, () => {
    requests++
    return new Promise<Access>((resolve) => {
      grant = resolve
    })
  })
  const { controller, devices } = monitor()
  const first = controller.connect()
  const second = controller.connect()
  assert.equal(requests, 1)
  controller.disconnect()
  grant(access)
  await Promise.all([first, second])
  assert.equal(keyboard.onmidimessage, null)

  const third = controller.connect()
  grant(access)
  await third
  assert.equal(requests, 2)
  assert.deepEqual(devices, [[], ['Keys']])
  controller.disconnect()
})
