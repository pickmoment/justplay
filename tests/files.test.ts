import assert from 'node:assert/strict'
import test from 'node:test'
import { exportFile, readFile } from '../src/files'
import { emptyProject } from '../src/project'

test('JSON round-trips editable project data and assigns a new project ID', async () => {
  const original = emptyProject('밤 산책')
  original.quantize = 0.35
  original.mixer.guitar.solo = true
  original.notes.push({
    id: 'strum',
    track: 'guitar',
    midi: 55,
    start: 1.13,
    duration: 0.41,
    velocity: 0.47,
    style: 'mute',
  })
  const blob = await exportFile(original, 'json')
  const imported = await readFile(new File([blob], 'project.json'))

  assert.notEqual(imported.id, original.id)
  assert.deepEqual({ ...imported, id: original.id, updated: original.updated }, original)
})

test('JSON import rejects invalid note ranges and malformed data', async () => {
  const original = emptyProject()
  original.notes.push({ id: 'invalid', track: 'piano', midi: 128, start: 0, duration: 1, velocity: 1 })
  const blob = await exportFile(original, 'json')
  await assert.rejects(readFile(new File([blob], 'bad.json')), /JustPlay 프로젝트 JSON/)
  await assert.rejects(readFile(new File(['null'], 'wrong.json')), /JustPlay 프로젝트 JSON/)
})

test('MIDI export follows the audible mix and quantization while retaining the loop length', async () => {
  const original = emptyProject('밤 산책')
  original.bpm = 110
  original.bars = 8
  original.quantize = 1
  original.mixer.piano.muted = true
  original.mixer.drums.volume = 0.63
  original.notes.push(
    { id: 'muted', track: 'piano', midi: 60, start: 2, duration: 1, velocity: 1 },
    { id: 'audible', track: 'drums', midi: 36, start: 3.16, duration: 0.25, velocity: 0.6 },
  )
  const blob = await exportFile(original, 'mid')
  const imported = await readFile(new File([blob], 'project.mid'))

  assert.equal(blob.type, 'audio/midi')
  assert.equal(imported.name, original.name)
  assert.equal(imported.bpm, 110)
  assert.equal(imported.bars, 8)
  assert.equal(imported.quantize, 0)
  assert.equal(imported.notes.length, 1)
  const [note] = imported.notes
  assert.equal(note.track, 'drums')
  assert.equal(note.midi, 36)
  assert.equal(note.start, 3.25)
  assert.equal(note.duration, 0.25)
  assert.ok(Math.abs(note.velocity - 0.6) <= 1 / 127)
  assert.ok(Math.abs(imported.mixer.drums.volume - 0.63) <= 1 / 127)
})

test('MIDI import reads a format 0 file with running status and rejects truncated chunks', async () => {
  const track = [
    0,
    0xc0,
    33, // General MIDI electric bass.
    0,
    0x90,
    40,
    100, // First note on.
    48,
    43,
    96, // Second note on with running status.
    48,
    40,
    0, // Velocity-zero note on ends the first note.
    48,
    43,
    0,
    0,
    255,
    47,
    0, // End of track.
  ]
  const midi = new Uint8Array([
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
    track.length,
    ...track,
  ])
  const imported = await readFile(new File([midi], 'bass.mid'))
  assert.equal(imported.bpm, 120)
  assert.deepEqual(
    imported.notes.map(({ track, midi, start, duration }) => [track, midi, start, duration]),
    [
      ['bass', 40, 0, 1],
      ['bass', 43, 0.5, 1],
    ],
  )
  await assert.rejects(readFile(new File([midi.subarray(0, -1)], 'broken.mid')), /표준 MIDI/)
})
