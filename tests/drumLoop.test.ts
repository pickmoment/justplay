import test from 'node:test'
import assert from 'node:assert/strict'
import { DrumLoop } from '../src/drumLoop'
import type { Project } from '../src/types'

function rig() {
  let time = 10,
    tick: (() => void) | undefined
  const played: { midi: number; at: number }[] = []
  const clicks: { at: number; accent: boolean }[] = []
  const saved: Project[] = []
  Object.assign(globalThis, {
    window: {
      setInterval: (cb: () => void) => {
        tick = cb
        return 1
      },
      clearInterval: () => {
        tick = undefined
      },
    },
  })
  const loop = new DrumLoop({
    ready: () => true,
    time: () => time,
    play: (note, at) => played.push({ midi: note.midi, at }),
    click: (at, accent) => clicks.push({ at, accent }),
    silence: () => {},
    save: async (p) => {
      saved.push(p)
    },
  })
  loop.setTempo(120)
  function advance(t: number) {
    const end = time + t
    while (time + 0.02 < end) {
      time += 0.02
      tick?.()
    }
    time = end
    tick?.()
  }
  function hit(midi: number, delay = 0, style?: string) {
    return loop.capture(midi, 0.74, time + delay, style)
  }
  return { loop, advance, hit, played, clicks, saved }
}
test('recording is opt-in and first hit starts the cycle, overdubbing one layer per nonempty pass', async () => {
  const { loop, advance, hit, played, saved } = rig()
  hit(51)
  loop.toggle()
  advance(1.25)
  assert.equal(loop.snapshot().running, false)
  hit(42)
  advance(0.25)
  hit(42)
  advance(1.6)
  assert.equal(played.length, 0)
  advance(0.21)
  hit(36)
  advance(0.25)
  assert.deepEqual(played, [
    { midi: 42, at: 13.25 },
    { midi: 42, at: 13.5 },
  ])
  advance(4)
  hit(38)
  assert.equal(loop.snapshot().layers.length, 3)
  loop.listen()
  hit(37)
  loop.undo()
  await loop.save()
  assert.deepEqual(
    saved[0].notes.map((n) => n.midi),
    [42, 42, 36],
  )
  assert.equal(saved[0].bpm, 120)
  assert.equal(saved[0].bars, 1)
  assert.equal(saved[0].quantize, 1)
  assert.ok(loop.snapshot().running)
  loop.stop()
  const count = played.length
  advance(6)
  assert.equal(played.length, count)
  loop.togglePlay()
  assert.equal(played.length, count + 2)
})
test('loop undo, clear, recovery and cancellation preserve valid hits', async () => {
  const { loop, advance, hit, saved } = rig()
  loop.toggle()
  loop.setBars(2)
  hit(42)
  advance(0.5)
  hit(42, 0.02)?.()
  loop.setBars(1)
  assert.equal(loop.snapshot().bars, 2)
  loop.toggleArm()
  loop.toggleArm()
  hit(38)
  assert.equal(loop.snapshot().layers.length, 2)
  loop.undo()
  loop.clear()
  assert.equal(loop.hasNotes, false)
  loop.undo()
  loop.toggleSnap()
  await loop.save()
  assert.equal(saved[0].notes.length, 1)
  assert.equal(saved[0].quantize, 0)
  assert.equal(saved[0].bars, 2)
  assert.equal(loop.snapshot().running, false)
  loop.toggle()
  hit(40)
  assert.equal(loop.snapshot().running, false)
})
test('standalone metronome never plays a hidden loop and accents every fourth beat', () => {
  const { loop, advance, hit, played, clicks } = rig()
  loop.toggle()
  hit(38)
  loop.toggle()
  loop.toggleMetro()
  advance(2.1)
  assert.deepEqual(
    clicks.map((c) => c.accent),
    [true, false, false, false, true],
  )
  assert.deepEqual(
    clicks.map((c) => c.at),
    [10, 10.5, 11, 11.5, 12],
  )
  assert.equal(played.length, 0)
  loop.toggleMetro()
  assert.equal(loop.snapshot().running, false)
  advance(2)
  assert.equal(clicks.length, 5)
})
test('changing tempo preserves the beat and keeps the click on the drum loop', () => {
  const { loop, hit, advance, played, clicks } = rig()
  loop.toggle()
  hit(36)
  loop.toggleMetro()
  advance(0.75)
  loop.setTempo(60)
  assert.equal(loop.beat, 1.5)
  advance(2.55)
  assert.equal(played[0].at, 13.25)
  assert.deepEqual(clicks.at(-1), { at: 13.25, accent: true })
  loop.stop()
  assert.equal(loop.snapshot().metro, false)
})
test('flam notes are distinct and a grid-snapped downbeat is never doubled', () => {
  const { loop, hit, advance, played } = rig()
  loop.toggle()
  hit(36)
  advance(1.97)
  hit(38)
  hit(38, 0.025, 'flam:0.05')
  advance(0.22)
  assert.deepEqual(
    played.map((p) => p.midi),
    [36],
  )
  advance(2)
  assert.deepEqual(
    played.filter((p) => p.midi === 38).map((p) => p.at),
    [14, 14.025],
  )
})
test('the metronome can be started alone after stopping a recorded beat', () => {
  const { loop, hit, advance, played, clicks } = rig()
  loop.toggle()
  hit(36)
  loop.stop()
  loop.toggleMetro()
  advance(2.1)
  assert.equal(played.length, 0)
  assert.equal(clicks.length, 5)
  assert.equal(loop.snapshot().running, false)
  loop.togglePlay()
  advance(2)
  assert.equal(played[0].at, 14)
  loop.toggleMetro()
  assert.equal(loop.snapshot().running, true)
})
test('flam crossing a rounding boundary belongs to one undo layer', () => {
  const { loop, hit, advance } = rig()
  loop.toggle()
  hit(36)
  advance(1.92)
  hit(38)
  hit(38, 0.025, 'flam:0.05')
  assert.equal(loop.snapshot().layers.length, 1)
})
