import test from 'node:test'
import assert from 'node:assert/strict'
import { DrumLoop } from '../src/drumLoop'
import { drumPreferences, saveDrumPreferences } from '../src/drums'
import { changeHit, loopGridKey, shiftHit, stepCells, stepOf } from '../src/loopPattern'
import type { Project } from '../src/types'

test('loop cursor crosses measures in both directions and stays on the available sounds', () => {
  for (const bars of [1, 2, 4]) {
    const first = { bar: 0, row: 0, step: 0 }
    const last = { bar: bars - 1, row: 0, step: 15 }
    assert.deepEqual(loopGridKey('ArrowLeft', first, bars, 3), last)
    assert.deepEqual(loopGridKey('ArrowRight', last, bars, 3), first)
    assert.deepEqual(loopGridKey('ArrowUp', first, bars, 3), first)
    assert.deepEqual(loopGridKey('ArrowDown', last, bars, 3), { ...last, row: 1 })
    assert.deepEqual(loopGridKey('ArrowDown', { ...last, row: 2 }, bars, 3), { ...last, row: 2 })
    assert.deepEqual(loopGridKey('Home', last, bars, 3), { ...last, step: 0 })
    assert.deepEqual(loopGridKey('End', first, bars, 3), { ...first, step: 15 })
    for (let bar = 1; bar < bars; bar++) {
      const before = { bar: bar - 1, row: 1, step: 15 }
      const after = { bar, row: 1, step: 0 }
      assert.deepEqual(loopGridKey('ArrowRight', before, bars, 3), after)
      assert.deepEqual(loopGridKey('ArrowLeft', after, bars, 3), before)
    }
  }
})

test('grid entry and delete shortcuts leave tab, dialog and transport shortcuts untouched', () => {
  const key = (key: string) => loopGridKey(key, { bar: 0, row: 0, step: 0 }, 1, 3)
  for (const k of ['Enter', ' ']) assert.equal(key(k), 'choose')
  for (const k of ['Backspace', 'Delete']) assert.equal(key(k), 'delete')
  for (const k of ['Tab', 'Escape', 'p', 'z']) assert.equal(key(k), undefined)
})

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
test('step entry temporarily follows score tempo across the full range while keeping the click in phase', () => {
  const { loop, advance, clicks } = rig()
  loop.toggleMetro()
  advance(0.25)
  loop.setScoreTempo(60)
  assert.equal(loop.beat, 0.5)
  advance(0.5)
  assert.equal(clicks.at(-1)?.at, 10.75)
  loop.setScoreTempo(300)
  assert.equal(loop.tempo, 300)
  advance(0.2)
  assert.ok(Math.abs(clicks.at(-1)!.at - 10.95) < 1e-7)
  loop.setScoreTempo(20)
  loop.setTempo(150)
  loop.setScoreTempo(0)
  assert.equal(loop.tempo, 20)
  loop.setScoreTempo()
  assert.equal(loop.tempo, 120)
  assert.ok(Math.abs(loop.beat - 2) < 1e-7)
})

test('first-hit start waits through the metronome and anchors the loop to the first hit', () => {
  const { loop, advance, hit, played, clicks } = rig()
  loop.toggleMetro()
  loop.toggle()
  advance(0.75)
  assert.equal(loop.snapshot().running, false)
  assert.equal(clicks.length, 2)
  hit(36)
  assert.equal(loop.snapshot().layers[0].notes[0].start, 0)
  assert.deepEqual(clicks.at(-1), { at: 10.75, accent: true })
  advance(2)
  assert.deepEqual(played, [{ midi: 36, at: 12.75 }])
  loop.stop()
  loop.toggleArm()
  advance(0.5)
  assert.equal(loop.snapshot().running, false)
  hit(38)
  assert.equal(loop.snapshot().layers[1].notes[0].start, 0)
  assert.equal(played.at(-1)?.at, 13.25)
})

test('automatic start captures leading rests and changing mode never restarts a playing layer', () => {
  const { loop, advance, hit, played } = rig()
  loop.toggle()
  loop.setAutoStart(true)
  assert.ok(loop.snapshot().running)
  advance(0.5)
  hit(36)
  assert.equal(loop.snapshot().layers[0].notes[0].start, 1)
  loop.setAutoStart(false)
  assert.equal(loop.beat, 1)
  loop.toggleArm()
  advance(0.5)
  loop.toggleArm()
  hit(38)
  assert.equal(loop.snapshot().layers[1].notes[0].start, 2)
  advance(2)
  assert.deepEqual(played, [
    { midi: 36, at: 12.5 },
    { midi: 38, at: 13 },
  ])
  loop.stop()
  loop.setAutoStart(true)
  assert.equal(loop.snapshot().running, false)
  loop.toggleArm()
  assert.ok(loop.snapshot().running)
  loop.clear()
  assert.ok(loop.snapshot().running)
  loop.undo()
  assert.equal(loop.snapshot().running, false)
  assert.equal(loop.snapshot().layers.length, 2)
})

test('an empty automatic loop follows the click and can return to waiting without turning the click off', () => {
  const { loop, advance, hit, clicks } = rig()
  loop.setAutoStart(true)
  loop.toggleMetro()
  advance(0.5)
  loop.toggle()
  assert.equal(loop.beat, 1)
  assert.ok(loop.snapshot().running)
  loop.setAutoStart(false)
  assert.equal(loop.snapshot().running, false)
  advance(1)
  assert.equal(clicks.length, 4)
  loop.setAutoStart(true)
  hit(42)
  assert.equal(loop.snapshot().layers[0].notes[0].start, 3)
})

test('loop start preference survives tempo and layout changes and defaults safely for legacy settings', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  let value = JSON.stringify({ single: true, bpm: 96 })
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: () => value,
      setItem: (_key: string, next: string) => {
        value = next
      },
    },
  })
  try {
    const { loop } = rig()
    assert.equal(loop.snapshot().autoStart, false)
    loop.setAutoStart(true)
    loop.setTempo(105)
    assert.deepEqual(drumPreferences(), { single: true, bpm: 105, autoStart: true })
    saveDrumPreferences({ ...drumPreferences(), single: false })
    const reopened = rig().loop
    reopened.toggle()
    assert.ok(reopened.snapshot().running)
    reopened.setAutoStart(false)
    assert.equal(reopened.snapshot().running, false)
    assert.equal(drumPreferences().autoStart, false)
  } finally {
    if (original) Object.defineProperty(globalThis, 'localStorage', original)
    else Reflect.deleteProperty(globalThis, 'localStorage')
  }
})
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

test('preview isolates a layer at the current beat, blocks capture and cancels without changing the take', () => {
  const { loop, advance, hit, played } = rig()
  loop.toggle()
  hit(36)
  advance(0.25)
  loop.toggleArm()
  loop.toggleArm()
  hit(38)
  const { layers } = loop.snapshot()
  loop.previewEdit({ layers: [layers[1]], snap: false })
  assert.equal(loop.beat, 0.5)
  assert.equal(loop.recording, false)
  hit(49)
  advance(2.1)
  assert.deepEqual(played, [{ midi: 38, at: 12.25 }])
  loop.finishEdit()
  assert.equal(loop.snapshot().layers, layers)
  assert.equal(loop.snapshot().snap, true)
  assert.equal(loop.recording, true)
  advance(2)
  assert.deepEqual(played.slice(1), [
    { midi: 36, at: 14 },
    { midi: 38, at: 14.25 },
  ])
})

test('edits preserve other layers and save the new velocity, timing, added hit and quantization', async () => {
  const { loop, advance, hit, saved, played } = rig()
  loop.toggle()
  loop.setBars(2)
  hit(36)
  advance(0.5)
  hit(38)
  loop.toggleArm()
  loop.toggleArm()
  hit(38)
  loop.stop()
  const { layers } = loop.snapshot()
  const original = { layers, snap: false }
  const hits = stepCells(original, 2, 0, -1).get(38)![4]
  assert.equal(hits.length, 2)
  assert.equal(stepCells(original, 2, 0, 1).get(38)![4].length, 1)
  const moved = { ...shiftHit(hits[0].note, 0.25 + 0.02, 2), velocity: 0.32 }
  const changed = changeHit(original, { note: moved, layer: 0 })
  assert.equal(changed.layers[1], layers[1])
  assert.equal(hits[0].note.start, 1)
  const added = { ...moved, id: 'extra', start: 7.75, midi: 49 }
  const result = changeHit(changed, { note: added, layer: 1 })
  assert.equal(stepCells(result, 2, 1, -1).get(49)![15][0].note, added)
  loop.previewEdit(result)
  loop.audition(moved)
  assert.deepEqual(played, [{ midi: 38, at: 10.5 }])
  loop.finishEdit(result)
  await loop.save()
  assert.equal(saved[0].quantize, 0)
  assert.deepEqual(saved[0].notes, [layers[0].notes[0], moved, hits[1].note, added])
  loop.undo()
  assert.deepEqual(loop.snapshot().layers, [changed.layers[0]])
})

test('removing the last hit in a layer is reversible and clearing the entire draft can be restored', () => {
  const { loop, hit } = rig()
  loop.toggle()
  hit(42)
  const { layers, snap } = loop.snapshot()
  const empty = changeHit({ layers, snap }, { note: layers[0].notes[0], layer: 0 }, true)
  loop.previewEdit(empty)
  assert.ok(loop.steps().every((v) => v === 0))
  loop.finishEdit()
  assert.equal(loop.steps()[0], 0.74)
  loop.previewEdit(empty)
  loop.finishEdit(empty)
  assert.equal(loop.hasNotes, false)
  assert.equal(loop.snapshot().running, false)
  assert.ok(loop.snapshot().canRestore)
  loop.undo()
  assert.equal(loop.snapshot().layers, layers)
})

test('step moves cross the loop seam without losing microtiming or collapsing flam hits', () => {
  const { loop, hit } = rig()
  loop.toggle()
  loop.setBars(4)
  hit(38)
  hit(38, 0.025, 'flam:0.05')
  const hits = stepCells(loop.snapshot(), 4, 0, -1).get(38)![0]
  assert.equal(hits.length, 2)
  const last = shiftHit(hits[1].note, -0.25, 4)
  assert.equal(stepOf(last, 4, true), 63)
  assert.equal(last.style, 'flam:0.05')
  assert.ok(Math.abs(shiftHit(last, 0.25, 4).start - 0.05) < 1e-8)
  assert.equal(stepOf(shiftHit(hits[0].note, -0.03, 4), 4, false), 0)
})
