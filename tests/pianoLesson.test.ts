import assert from 'node:assert/strict'
import test from 'node:test'
import { blackKeys, melodyKeys, scaleKeys, scales, splitScaleKeys } from '../src/piano'
import { readMidi, readPerformance, writeMidi, type PerformanceNote } from '../src/midi'
import {
  beginning,
  cueGroups,
  exampleLesson,
  lesson,
  lessonHints,
  lessonPitches,
  playback,
  remainingNotes,
  strike,
} from '../src/pianoLesson'
import { practiceProject, practiceSongs } from '../src/practiceSongs'

function note(
  midi: number,
  start: number,
  part = 'right',
  track: PerformanceNote['track'] = 'piano',
): PerformanceNote {
  return { midi, start, part, track, duration: 0.5, velocity: 0.8 }
}

test('mistakes wait, chords accept either order, repeats need a fresh strike, completion stays put', () => {
  const song = lesson('duet', [note(64, 0), note(60, 0, 'left'), note(64, 0), note(60, 1), note(60, 2)])
  const groups = cueGroups(song)
  assert.deepEqual(groups, [[60, 64], [60], [60]])
  assert.deepEqual(cueGroups({ ...song, selected: 'left' }), [[60]])
  const first = strike(groups, beginning, 64)
  assert.equal(strike(groups, first, 64), first)
  const wrong = strike(groups, first, 48)
  assert.deepEqual(wrong, { index: 0, played: [64], mistake: 48 })
  const second = strike(groups, wrong, 60)
  assert.deepEqual(second, { index: 1, played: [], mistake: null })
  const end = strike(groups, strike(groups, second, 60), 60)
  assert.equal(end.index, 3)
  assert.equal(strike(groups, end, 64), end)
})

test('memory mode reveals only the current answer after an error and hides it after correction', () => {
  const groups = [[73], [73], [81]]
  const hidden = { targets: [], upcoming: [] }
  assert.deepEqual(lessonHints(groups, beginning, true), hidden)
  assert.deepEqual(remainingNotes(groups, beginning), [73])
  const miss = strike(groups, beginning, 72)
  assert.equal(miss.index, 0)
  assert.equal(miss.mistake, 72)
  assert.deepEqual(lessonHints(groups, miss, true), { targets: [73], upcoming: [] })
  const again = strike(groups, miss, 0)
  assert.equal(again.mistake, 0)
  assert.deepEqual(lessonHints(groups, again, true), { targets: [73], upcoming: [] })
  const hit = strike(groups, again, 73)
  assert.equal(hit.index, 1)
  assert.equal(hit.mistake, null)
  assert.deepEqual(lessonHints(groups, hit, true), hidden)
  assert.deepEqual(lessonHints(groups, hit, false), { targets: [73], upcoming: [81] })
  const end = strike(groups, strike(groups, hit, 73), 81)
  assert.equal(end.index, 3)
  assert.deepEqual(lessonHints(groups, end, true), hidden)
})

test('memory mode preserves chord progress and reveals only missing notes on mistakes', () => {
  const groups = [[60, 64, 67], [72]]
  const first = strike(groups, beginning, 64)
  const wrong = strike(groups, first, 65)
  assert.deepEqual(lessonHints(groups, wrong, true), { targets: [60, 67], upcoming: [] })
  const corrected = strike(groups, wrong, 67)
  assert.deepEqual(lessonHints(groups, corrected, true), { targets: [], upcoming: [] })
  assert.deepEqual(remainingNotes(groups, corrected), [60])
  assert.deepEqual(lessonHints(groups, corrected, false), { targets: [60], upcoming: [72] })
  assert.equal(strike(groups, corrected, 60).index, 1)
})

test('next cue stays through partial chords, handles shared notes and stops at the end', () => {
  const groups = [[60, 64], [64, 67], [67]]
  const first = lessonHints(groups, beginning)
  assert.deepEqual(first, { targets: [60, 64], upcoming: [64, 67] })
  assert.deepEqual(lessonHints(groups, strike(groups, beginning, 67)), first)
  const partial = strike(groups, beginning, 60)
  assert.deepEqual(lessonHints(groups, partial), { targets: [64], upcoming: [64, 67] })
  const second = strike(groups, partial, 64)
  assert.deepEqual(lessonHints(groups, second), { targets: [64, 67], upcoming: [67] })
  const last = strike(groups, strike(groups, second, 67), 64)
  assert.deepEqual(lessonHints(groups, last), { targets: [67], upcoming: [] })
  assert.deepEqual(lessonHints(groups, strike(groups, last, 67)), { targets: [], upcoming: [] })
})

test('all practice songs can be played to completion and preview starts on the melody', () => {
  for (const entry of practiceSongs) {
    const song = exampleLesson(practiceProject(entry))
    assert.equal(song.notes[0].start, 0)
    const groups = cueGroups(song)
    const done = groups.flat().reduce((p, n) => strike(groups, p, n), beginning)
    assert.equal(done.index, groups.length)
    assert.ok(groups.length > 10)
    assert.equal(
      groups.some((group) => group.length > 1),
      !!entry.twoHands,
    )
  }
})

test('lessons retain the selected layout, moving by whole octaves only when needed', () => {
  const grid = [...scaleKeys(0, 0).flat(), ...blackKeys(0)].map((p) => p.midi)
  assert.deepEqual(lessonPitches(grid, [48, 76]), grid)
  assert.deepEqual(
    lessonPitches(grid, [73]),
    grid.map((n) => n + 12),
  )
  const split = [...splitScaleKeys(0, 0).flat(), ...blackKeys(0)].map((p) => p.midi)
  assert.deepEqual(lessonPitches(split, [41, 60, 79]), split)
  const high = split.map((n) => n + 12)
  assert.deepEqual(lessonPitches(high, [60]), high)
  const hands = [...melodyKeys(0, 0).flat(), ...blackKeys(0)].map((p) => p.midi)
  assert.deepEqual(
    lessonPitches(hands, [48]),
    hands.map((n) => n - 12),
  )
})

test('all MIDI notes are reachable on each scale and layout, including easy keyboards', () => {
  const layouts = [13, 25].map((width) => Array.from({ length: width }, (_, i) => 60 + i))
  for (const [i, scale] of scales.entries()) {
    for (const rows of [scaleKeys(i, 0), splitScaleKeys(i, 0), scaleKeys(i, 0).slice(0, 2), melodyKeys(i, 0)]) {
      layouts.push([...rows.flat(), ...blackKeys(0)].map((p) => p.midi))
    }
    layouts.push([...scale.steps, 12].map((step) => scale.root + step))
  }
  for (const layout of layouts) {
    for (let n = 0; n <= 127; n++) {
      const notes = lessonPitches(layout, [n])
      assert.equal(notes.length, layout.length)
      assert.ok(notes.includes(n))
      const changed = notes.filter((note, i) => (note - layout[i]) % 12 !== 0)
      assert.ok(changed.length <= 1)
      if (layout.some((pitch) => (pitch - n) % 12 === 0)) assert.equal(changed.length, 0)
    }
  }
})

test('listen once plays every part without advancing practice or highlighting accompaniment', () => {
  const song = lesson('song', [
    note(36, 0, 'kit', 'drums'),
    note(62, 0),
    note(60, 0.5),
    note(53, 1, 'strum', 'guitar'),
  ])
  const groups = cueGroups(song)
  assert.deepEqual(groups, [[62], [60]])
  const progress = strike(groups, beginning, 62)
  const plays: number[] = []
  const paint = playback(song, (n) => plays.push(n.midi))
  assert.deepEqual(paint(-0.04), [])
  assert.deepEqual(paint(0), [62])
  assert.deepEqual(paint(0.45), [62])
  assert.deepEqual(paint(0.51), [60])
  assert.deepEqual(paint(1.1), [])
  assert.equal(paint(1.5), null)
  assert.equal(paint(2), null)
  assert.deepEqual(plays, [36, 62, 60, 53])
  assert.deepEqual(groups[progress.index], [60])
  assert.throws(() => lesson('kit', [note(42, 0, 'kit', 'drums')]), /멜로디/)
})

test('MIDI playback follows changing tempo and sustain across note-off', () => {
  const data = [
    0, 0x90, 60, 100, 0, 0xb0, 64, 127, 96, 0xff, 81, 3, 0x0f, 0x42, 0x40, 0, 0x80, 60, 0, 96, 0xb0, 64, 0, 0,
    0x90, 64, 80, 96, 0x80, 64, 0, 0, 0xff, 47, 0,
  ]
  const file = new Uint8Array([
    77,
    84,
    104,
    100,
    0,
    0,
    0,
    6,
    0,
    0,
    0,
    1,
    0,
    96,
    77,
    84,
    114,
    107,
    0,
    0,
    0,
    data.length,
    ...data,
  ])
  const notes = readPerformance(file.buffer)
  assert.deepEqual(
    notes.map((n) => [n.midi, n.start, n.duration]),
    [
      [60, 0, 1.5],
      [64, 1.5, 1],
    ],
  )
})

test('long MIDI files can be practiced independently of recording projects', async () => {
  const p = practiceProject(practiceSongs[0])
  p.bars = 100
  p.notes.push({ ...p.notes.find((n) => n.track === 'piano')!, midi: 98, start: 390 })
  const bytes = await writeMidi(p).arrayBuffer()
  assert.throws(() => readMidi(bytes), /64마디/)
  const song = lesson('long', readPerformance(bytes))
  assert.deepEqual(cueGroups(song).at(-1), [98])
})
