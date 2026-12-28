import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { adjustTiming, nudgeTiming } from '../src/noteTiming'
import { TakeRoll } from '../src/TakeRoll'
import { emptyProject } from '../src/project'
import { readMidi, writeMidi } from '../src/midi'
import type { Note } from '../src/types'

const note: Note = {
  id: 'one',
  track: 'guitar',
  midi: 63,
  velocity: 0.73,
  start: 3.75,
  duration: 0.5,
  style: 'strum-up',
}

test('moving snaps the start, keeps the articulation and length, and crosses measures without wrapping', () => {
  assert.deepEqual(adjustTiming(note, 'move', 0.4, 2, 0.25), { ...note, start: 4.25 })
  assert.deepEqual(adjustTiming(note, 'move', -10, 2, 0.25), { ...note, start: 0 })
  assert.deepEqual(adjustTiming(note, 'move', 10, 2, 0.25), { ...note, start: 7.5 })
  assert.deepEqual(adjustTiming(note, 'move', 0.04, 2), { ...note, start: 3.79 })
})

test('each resize grip preserves the opposite endpoint and respects both project boundaries', () => {
  assert.deepEqual(adjustTiming(note, 'start', -0.41, 2, 0.25), { ...note, start: 3.25, duration: 1 })
  assert.deepEqual(adjustTiming(note, 'end', 0.41, 2, 0.25), { ...note, duration: 1 })
  assert.deepEqual(adjustTiming(note, 'start', -8, 2), { ...note, start: 0, duration: 4.25 })
  assert.deepEqual(adjustTiming(note, 'end', 8, 2), { ...note, duration: 4.25 })
  assert.deepEqual(adjustTiming(note, 'start', 2, 2, 0.125), { ...note, start: 4.125, duration: 0.125 })
  const short = { ...note, duration: 0.04 }
  assert.ok(Math.abs(adjustTiming(short, 'end', -1, 2).duration - 0.01) < 1e-8)
  assert.equal(adjustTiming(short, 'end', -1, 2, 0.25).duration, 0.04)
})

test('arrows choose the next grid line on either side of an off-grid start and allow fine edits', () => {
  const raw = { ...note, start: 1.31 }
  for (const [grid, left, right] of [
    [0.5, 1, 1.5],
    [0.25, 1.25, 1.5],
    [0.125, 1.25, 1.375],
    [0, 1.3, 1.32],
  ]) {
    assert.equal(nudgeTiming(raw, 'move', -1, 2, grid).start, left)
    assert.equal(nudgeTiming(raw, 'move', 1, 2, grid).start, right)
  }
  assert.equal(nudgeTiming(note, 'end', 1, 2, 0.25).duration, 0.75)
  assert.equal(nudgeTiming(note, 'end', -1, 2, 0.25).duration, 0.25)
})

test('a sustained note has a grip only at its real endpoints, including on the next page', () => {
  const markup = (from: number, selected = note) =>
    renderToStaticMarkup(
      createElement(TakeRoll, {
        track: note.track,
        notes: [selected],
        selected,
        from,
        bars: 2,
        playing: false,
        busy: false,
        cursor: { current: null },
        select: () => {},
        add: () => {},
        commit: () => {},
      }),
    )
  assert.match(markup(0), /시작점 조절/)
  assert.doesNotMatch(markup(0), /끝점 조절/)
  assert.match(markup(4), /끝점 조절/)
  assert.doesNotMatch(markup(4), /시작점 조절/)
  const html = markup(0, { ...note, duration: 0.02 })
  for (const label of [
    '시작점 조절',
    '끝점 조절',
    '편집 간격',
    '음 앞당기기',
    '음 뒤로 옮기기',
    '음 늘리기',
    '음 줄이기',
  ])
    assert.ok(html.includes(label))
})

test('changed start and duration survive MIDI export without moving the other chord tone', async () => {
  const p = emptyProject('편집')
  const moved = adjustTiming(note, 'move', 0.25, p.bars, 0.25)
  p.notes = [adjustTiming(moved, 'end', 0.625, p.bars, 0.125), { ...note, id: 'two', midi: 67 }]
  const imported = readMidi(await writeMidi(p).arrayBuffer())
  assert.deepEqual(
    imported.notes.map((n) => [n.midi, n.start, n.duration]),
    [
      [67, 3.75, 0.5],
      [63, 4, 1.125],
    ],
  )
})
