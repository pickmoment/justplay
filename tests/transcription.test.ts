import assert from 'node:assert/strict'
import test from 'node:test'
import { captureKeys, insertStep, noteSymbol, previewSteps } from '../src/transcription'
import { parseMelody, textLimit } from '../src/lessonText'

const score = { text: '', bpm: 60, beats: 4, division: 4 }
const start = { from: 0, to: 0 }

test('only snapshot keys held at the last attack and keep the chord after all releases', () => {
  let symbol = ''
  const down = captureKeys((keys) => {
    symbol = noteSymbol(keys)
  })
  const g = down(67)
  const c = down(60)
  const otherC = down(60)
  c()
  const e = down(64)
  g()
  e()
  otherC()
  assert.equal(symbol, '[C4 E4 G4]')
  const first = insertStep(score, start, symbol, 4)
  const second = insertStep({ ...score, text: first.text }, first, symbol, 4)
  assert.equal(second.text, '[C4 E4 G4] [C4 E4 G4]')
  const notes = parseMelody({ ...score, text: second.text })
  assert.deepEqual(
    notes.map((n) => [n.midi, n.start]),
    [
      [60, 0],
      [64, 0],
      [67, 0],
      [60, 1],
      [64, 1],
      [67, 1],
    ],
  )
  down(61)()
  assert.equal(symbol, 'C#4')
})

test('insert at a caret or replace a selection without changing surrounding text', () => {
  const result = insertStep({ ...score, text: '도 레\n미' }, { from: 2, to: 3 }, 'G4', 8)
  assert.deepEqual(result, { text: '도 G4:8\n미', from: 6, to: 6 })
  const next = insertStep({ ...score, text: result.text }, result, 'R', 4)
  assert.equal(next.text, '도 G4:8 R\n미')
  const bar = insertStep({ ...score, text: 'C4 |' }, { from: 4, to: 4 }, 'D4', 4)
  assert.equal(bar.text, 'C4 | D4:4')
  assert.throws(() => insertStep(score, start, '-', 4))
  assert.throws(() => insertStep({ ...score, text: 'x'.repeat(textLimit) }, start, 'C4', 4))
})

test('selected playback clips tied notes and keeps the original cue offsets', () => {
  const input = { ...score, text: 'D4 [C4 E4] [-C4 G4] -' }
  const song = previewSteps(input, { from: 12, to: 17 })
  assert.deepEqual(
    song.notes.map((n) => [n.midi, n.start, n.duration]),
    [
      [60, 0, 1],
      [67, 0, 1],
    ],
  )
  assert.deepEqual(song.cues, [{ from: 11, to: 19, start: 0, end: 1 }])
})

test('recent preview uses the last two measures of the current meter even without bar lines', () => {
  const song = previewSteps({ ...score, beats: 6, beatUnit: 8, text: 'C4:2 D4:2 E4:2 F4:2' }, 'recent')
  assert.deepEqual(
    song.notes.map((n) => [n.midi, n.start]),
    [
      [62, 0],
      [64, 2],
      [65, 4],
    ],
  )
  assert.equal(song.cues[0].from, 5)
  assert.equal(song.cues.at(-1)?.end, 6)
})

test('a selection inside repeated text never plays unselected notes between repeats', () => {
  const input = { ...score, text: '(C4 D4)*2' }
  assert.deepEqual(
    previewSteps(input, { from: 1, to: 3 }).notes.map((n) => n.midi),
    [60],
  )
  assert.deepEqual(
    previewSteps(input, { from: 0, to: 9 }).notes.map((n) => n.midi),
    [60, 62, 60, 62],
  )
})
