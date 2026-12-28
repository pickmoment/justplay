import assert from 'node:assert/strict'
import test from 'node:test'
import { NoteSchedule } from '../src/noteSchedule'
import { position, type Note } from '../src/types'

function note(midi: number, start: number, duration = 0.5): Note {
  return { id: String(midi), track: 'piano', start, duration, midi, velocity: 0.8 }
}

test('adjacent windows include each attack exactly once across seams and fractional boundaries', () => {
  const notes = [note(62, 0.1), note(63, 0.1), note(64, 3.97), note(65, 0), note(66, 3.8)]
  for (const quantize of [0, 0.5, 1]) {
    const score = new NoteSchedule(notes, 1, quantize)
    const expected = Array.from({ length: 10 }, (_, pass) =>
      notes.map((n) => [position(n, { bars: 1, quantize }) + pass * 4, n.midi]).sort((a, b) => a[0] - b[0]),
    ).flat()
    const actual: number[][] = []
    let from = 0
    for (const to of [...expected.map(([start]) => start), 40]) {
      score.between(from, to, (n, at) => actual.push([at, n.midi]))
      from = to
    }
    assert.deepEqual(actual, expected)
  }
})

test('highlights wrap sustained notes only after their first onset, with exclusive releases', () => {
  const score = new NoteSchedule([note(60, 3.75), note(64, 0, 4)], 1, 0)
  const played = new Map([['64', 0.4]])
  assert.deepEqual(score.active('piano', 0, played), [])
  assert.deepEqual(score.active('piano', 4, played), [60, 64])
  assert.deepEqual(score.active('piano', 4.25, played), [64])
  assert.deepEqual(score.active('bass', 4, played), [])
})

test('recorded chord insertion, duration changes and cancellation preserve simultaneous note order', () => {
  const first = note(60, 0.98)
  const next = note(62, 1.01)
  const score = new NoteSchedule([first], 1, 1)
  score.append(next)
  score.append(note(64, 1))
  score.finish(first, { ...first, duration: 2 })
  score.finish(next)
  assert.deepEqual(score.active('piano', 1, new Map()), [60, 64])
  assert.deepEqual(score.active('piano', 2.5, new Map()), [60])
})
