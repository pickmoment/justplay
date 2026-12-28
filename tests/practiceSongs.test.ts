import assert from 'node:assert/strict'
import test from 'node:test'
import { readMidi, readPerformance, writeMidi } from '../src/midi'
import { blackKeys, scaleKeys } from '../src/piano'
import { cueGroups, exampleLesson, lesson, lessonOctave } from '../src/pianoLesson'
import { practiceProject, practiceSongs, practiceStages } from '../src/practiceSongs'
import type { Note } from '../src/types'

const events = (notes: Note[]) =>
  notes.map(({ track, midi, start, duration }) => [track, midi, start, Math.round(duration * 960)]).sort()

test('the four stages retain the original songs and introduce bass, accidentals and harmony', () => {
  assert.deepEqual(
    practiceStages.map((_, i) => practiceSongs.filter((s) => s.stage === i).length),
    [8, 4, 4, 4],
  )
  assert.equal(new Set(practiceSongs.map((s) => s.name)).size, practiceSongs.length)
  for (const song of practiceSongs) {
    const groups = cueGroups(exampleLesson(practiceProject(song)))
    if (song.stage === 1) assert.ok(groups.some((g) => g.length === 2))
    if (song.stage === 2) assert.ok(groups.flat().some((n) => [1, 3, 6, 8, 10].includes(n % 12)))
    if (song.stage === 3) assert.ok(groups.some((g) => g.length > 1))
  }
})

test('birthday pickup plays before the downbeat, with a three-beat MIDI meter', async () => {
  const song = practiceSongs.find((s) => s.name === '생일 축하합니다')!
  const project = practiceProject(song)
  const preview = exampleLesson(project)
  assert.deepEqual(cueGroups(preview).slice(0, 3), [[60], [60], [53, 62]])
  assert.equal(preview.notes[2].start, 60 / song.bpm)
  const file = Buffer.from(await writeMidi(project).arrayBuffer())
  assert.ok(file.includes(Buffer.from([255, 88, 4, 3, 2, 24, 8])))
})

for (const song of practiceSongs) {
  test(`${song.name} has a count-in, playable piano cues and a MIDI round trip`, async () => {
    const project = practiceProject(song)
    const { notes, bars } = project
    const beats = song.beats ?? 4
    const intro = beats - (song.pickup?.length ?? 0) / 2
    assert.deepEqual(
      notes.filter((n) => n.track === 'drums').map((n) => n.start),
      Array.from({ length: intro }, (_, i) => i),
    )
    if (!song.accompaniment) assert.ok(notes.some((n) => n.track === 'guitar'))
    assert.ok(notes.every((n) => n.duration > 0 && n.start + n.duration <= (song.bars.length + 1) * beats))
    const piano = notes.filter((n) => n.track === 'piano')
    assert.equal(piano[0].start, intro)
    const ends = new Map<number, number>()
    for (const n of piano.sort((a, b) => a.start - b.start)) {
      assert.ok(Number.isInteger(n.start * 2))
      assert.ok(n.start >= (ends.get(n.midi) ?? 0), `overlapping pitch ${n.midi} at ${n.start}`)
      ends.set(n.midi, n.start + n.duration)
    }
    const groups = cueGroups(exampleLesson(project))
    for (const group of groups) {
      const octave = lessonOctave(group, true, 24)
      const keys = [...scaleKeys(0, octave).flat(), ...blackKeys(octave)]
      assert.ok(group.every((midi) => keys.some((k) => k.midi === midi)))
      for (const span of [12, 24]) {
        const pending = [...group]
        while (pending.length) {
          const base = 60 + 12 * lessonOctave(pending, false, span)
          assert.ok(pending[0] >= base && pending[0] <= base + span)
          pending.shift()
        }
      }
    }
    const file = await writeMidi(project).arrayBuffer()
    assert.deepEqual(cueGroups(lesson(song.name, readPerformance(file))), groups)
    const imported = readMidi(file)
    assert.equal(imported.name, song.name)
    assert.equal(imported.bpm, song.bpm)
    assert.equal(imported.bars, bars)
    assert.deepEqual(events(imported.notes), events(notes))
  })
}
