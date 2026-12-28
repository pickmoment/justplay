import test from 'node:test'
import assert from 'node:assert/strict'
import { pianoPattern, startPianoPattern, type PianoPattern } from '../src/pianoPattern'
import { pianoPads } from '../src/piano'
import type { PerformProps } from '../src/types'

const major = [48, 52, 55]

test('piano patterns voice triads, sevenths and power chords', () => {
  assert.deepEqual(pianoPattern('기본 화음', major), [major])
  assert.deepEqual(pianoPattern('아르페지오', major), [[48], [52], [55], [52]])
  assert.deepEqual(pianoPattern('발라드', major), [[48], [55], [60], [64]])
  assert.deepEqual(pianoPattern('왈츠', major), [[48], [52, 55], [52, 55]])
  assert.deepEqual(pianoPattern('발라드', [48, 55, 60]).flat(), [48, 55, 60, 67])
  for (const { notes } of pianoPads(false)) {
    for (const pattern of ['아르페지오', '발라드', '왈츠'] as const) {
      const played = pianoPattern(pattern, notes).flat()
      assert.equal(played[0], notes[0])
      assert.deepEqual(new Set(played.map((n) => n % 12)), new Set(notes.map((n) => n % 12)))
    }
  }
})

function rig(pattern: Exclude<PianoPattern, '기본 화음'>, once = false) {
  let now = 10
  let timer: (() => void) | undefined
  Object.assign(globalThis, {
    window: {
      setTimeout(callback: () => void) {
        timer = callback
        return 1
      },
      clearTimeout() {
        timer = undefined
      },
    },
  })
  const scheduled: { midi: number; time: number; cancelled: boolean }[] = []
  const steps: number[] = []
  const onPlay: PerformProps['onPlay'] = (midi, _, __, timing) => {
    const start = (timing!.group.start ??= now)
    const note = { midi, time: start + timing!.offset, cancelled: false }
    scheduled.push(note)
    return () => {
      note.cancelled = true
    }
  }
  const run = startPianoPattern({ audioTime: () => now, onPlay, bpm: 120 }, pattern, major, 0.8, once, (step) =>
    steps.push(step),
  )
  function tick(elapsed: number) {
    now = 10 + elapsed
    const callback = timer
    timer = undefined
    callback?.()
  }
  return { run, scheduled, steps, tick }
}

test('arpeggio schedules eighth notes ahead, starts the next cycle and cancels a pending note on release', () => {
  const { run, scheduled, steps, tick } = rig('아르페지오')
  for (const t of [0.25, 0.5, 0.75, 1]) {
    tick(t - 0.02)
    tick(t)
  }
  tick(1.23)
  assert.deepEqual(steps, [0, 1, 2, 3, 0])
  assert.deepEqual(
    scheduled.map((n) => n.time),
    [10, 10.25, 10.5, 10.75, 11, 11.25],
  )
  run.stop()
  tick(1.25)
  assert.deepEqual(
    scheduled.filter((n) => !n.cancelled).map((n) => n.midi),
    [48, 52, 55, 52, 48],
  )
  assert.equal(steps.length, 5)
})

test('waltz pairs upper notes on beats two and three and stops after a single accessible activation', () => {
  const { steps, scheduled, tick } = rig('왈츠', true)
  for (const t of [0.5, 1, 1.5, 2]) tick(t)
  assert.deepEqual(steps, [0, 1, 2, -1])
  assert.deepEqual(
    scheduled.map((n) => n.time),
    [10, 10.5, 10.5, 11, 11],
  )
})

test('tempo changes preserve fractional beats and a stalled timer skips missed notes', () => {
  const { run, scheduled, tick } = rig('발라드')
  tick(0.125)
  run.setTempo(60)
  tick(0.375)
  tick(0.875)
  tick(2.34)
  tick(2.375)
  assert.deepEqual(
    scheduled.map((n) => n.time),
    [10, 10.375, 10.875, 12.375],
  )
  assert.deepEqual(
    scheduled.map((n) => n.midi),
    [48, 55, 60, 55],
  )
})

test('recovering just after a beat keeps that attack and skips only the older steps', () => {
  const { steps, tick } = rig('아르페지오')
  tick(0.508)
  tick(0.75)
  assert.deepEqual(steps, [0, 2, 3])
})
