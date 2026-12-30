import type { Release } from './types'

type Channel = {
  held: Map<number, Release>
  sustained: Map<number, Release>
  pedalDown: boolean
}

type Device = {
  input: MIDIInput
  channels: Map<number, Channel>
}

function releaseNotes(notes: Map<number, Release>) {
  const releases = [...notes.values()]
  notes.clear()
  for (const release of releases) release()
}

function releaseDevice(device: Device) {
  const channels = [...device.channels.values()]
  device.channels.clear()
  for (const channel of channels) {
    releaseNotes(channel.held)
    releaseNotes(channel.sustained)
  }
}

export class Controller {
  private access?: MIDIAccess
  private connecting?: Promise<void>
  private readonly devices = new Map<string, Device>()
  private names?: string[]

  constructor(
    private readonly onNote: (midi: number, velocity: number) => Release,
    private readonly onChange: (devices: string[]) => void,
  ) {}

  static supported(): boolean {
    return typeof navigator !== 'undefined' && typeof navigator.requestMIDIAccess === 'function'
  }

  async connect(): Promise<void> {
    if (this.access) return
    if (this.connecting) return this.connecting
    if (!Controller.supported()) throw new Error('이 브라우저에서는 MIDI 입력을 사용할 수 없습니다.')

    const connecting = navigator
      .requestMIDIAccess({ sysex: false })
      .then((access) => {
        if (this.connecting !== connecting) return
        this.access = access
        access.addEventListener('statechange', this.syncDevices)
        this.syncDevices()
      })
      .finally(() => {
        if (this.connecting === connecting) this.connecting = undefined
      })
    this.connecting = connecting
    return connecting
  }

  releaseAll(): void {
    for (const device of this.devices.values()) releaseDevice(device)
  }

  disconnect(): void {
    this.connecting = undefined
    this.access?.removeEventListener('statechange', this.syncDevices)
    this.access = undefined
    for (const device of this.devices.values()) this.detach(device)
    this.publish([])
  }

  private publish(names: string[]) {
    if (this.names?.length === names.length && this.names.every((name, index) => name === names[index])) return
    this.names = names
    this.onChange([...names])
  }

  private readonly syncDevices = () => {
    if (!this.access) return
    const inputs = [...this.access.inputs.values()].filter((input) => input.state === 'connected')
    const connected = new Set(inputs)
    for (const device of this.devices.values()) {
      if (!connected.has(device.input)) this.detach(device)
    }
    for (const input of inputs) {
      if (this.devices.has(input.id)) continue
      const device: Device = { input, channels: new Map() }
      this.devices.set(input.id, device)
      input.onmidimessage = (event) => this.receive(device, event.data)
    }
    this.publish(inputs.map((input) => input.name || input.manufacturer || 'MIDI 장치'))
  }

  private detach(device: Device) {
    const { input } = device
    input.onmidimessage = null
    this.devices.delete(input.id)
    releaseDevice(device)
    void input.close().catch(() => {
      /* The port may already be unavailable. */
    })
  }

  private receive(device: Device, data: Uint8Array | null) {
    if (!data || data.length !== 3) return
    const [status, note, value] = data
    if (note > 127 || value > 127) return
    const command = status & 0xf0
    if (command !== 0x80 && command !== 0x90 && command !== 0xb0) return

    const number = status & 0x0f
    let channel = device.channels.get(number)
    if (!channel) {
      channel = { held: new Map(), sustained: new Map(), pedalDown: false }
      device.channels.set(number, channel)
    }

    if (command === 0xb0) {
      this.control(channel, note, value)
    } else if (command === 0x90 && value > 0) {
      const previous = channel.held.get(note) ?? channel.sustained.get(note)
      channel.held.delete(note)
      channel.sustained.delete(note)
      previous?.()
      const release = this.onNote(note, value / 127)
      if (device.channels.get(number) === channel) channel.held.set(note, release)
      else release()
    } else {
      const release = channel.held.get(note)
      if (!release) return
      channel.held.delete(note)
      if (channel.pedalDown) {
        release.lift?.()
        channel.sustained.set(note, release)
      } else release()
    }
  }

  private control(channel: Channel, number: number, value: number) {
    if (number === 64) {
      channel.pedalDown = value >= 64
      if (!channel.pedalDown) releaseNotes(channel.sustained)
    } else if (number === 121) {
      channel.pedalDown = false
      releaseNotes(channel.sustained)
    } else if (number === 120 || number === 123) {
      releaseNotes(channel.held)
      releaseNotes(channel.sustained)
    }
  }
}
