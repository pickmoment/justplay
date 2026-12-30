import assert from 'node:assert/strict'
import test from 'node:test'
import { humText, humTones, voicePitch, type PitchFrame } from '../src/humming'
import { createPitchDetector } from '../src/humSpectrum'
import { parseMelody, textMeters } from '../src/lessonText'

function tone(midi: number, rate: number) {
  const frequency = 440 * 2 ** ((midi - 69) / 12)
  return Float32Array.from({ length: Math.ceil(rate * 0.05) }, (_, i) => {
    const phase = (2 * Math.PI * frequency * i) / rate
    return 0.1 * Math.sin(phase) + 0.16 * Math.sin(2 * phase) + 0.04 * Math.sin(3 * phase)
  })
}

function analyse(audio: Float32Array, rate: number) {
  const detect = createPitchDetector(rate)
  const frames: PitchFrame[] = []
  for (let i = rate / 10; i <= audio.length; i += rate / 50) {
    frames.push({ time: i / rate, midi: detect(audio.subarray(0, i)) })
  }
  return humTones(frames)
}

test('simultaneous pitches survive a chord change, silence and a return to solo singing', () => {
  const chords = [[60, 64, 67], [57, 60, 64], [], [60, 67], [62], [60, 64, 67, 71]]
  for (const rate of [16000, 44100, 48000, 96000]) {
    const audio = new Float32Array(rate * 3.4)
    for (const [beat, chord] of chords.entries()) {
      for (const [voice, midi] of chord.entries()) {
        const hz = 440 * 2 ** ((midi - 69) / 12)
        for (let i = 0; i < rate / 2; i++) {
          const phase = 2 * Math.PI * hz * (beat / 2 + i / rate)
          const gain = 0.1 / (1 + voice * 0.6)
          audio[rate / 5 + (rate * beat) / 2 + i] +=
            gain * (Math.sin(phase) + 1.6 * Math.sin(phase * 2) + 0.4 * Math.sin(phase * 3))
        }
      }
    }
    const text = humText(analyse(audio, rate), 120, 4, 8)
    assert.equal(text, '[C4 E4 G4]:4 [A3 -C4 -E4]:4 R:4 [C4 G4]:4 | D4:4 [C4 E4 G4 B4]:4', String(rate))
    const parsed = parseMelody({ text, bpm: 120, beats: 4, division: 8 })
    assert.deepEqual(
      parsed.map((n) => [n.start, n.midi]),
      chords.flatMap((c, i) => c.filter((n) => !chords[i - 1]?.includes(n)).map((n) => [i / 2, n])),
    )
    assert.deepEqual(
      parsed.slice(0, 3).map((n) => n.duration),
      [1, 1, 0.5],
    )
  }
})

test('plain sine waves a fifth apart do not collapse into a common subharmonic', () => {
  const rate = 48000
  const audio = Float32Array.from({ length: rate }, (_, i) => {
    const phase = (2 * Math.PI * 220 * i) / rate
    return 0.1 * Math.sin(phase) + 0.05 * Math.sin(phase * 1.5)
  })
  assert.deepEqual(
    analyse(audio, rate).map((n) => n.midi),
    [57, 64],
  )
})

test('a bass note can move up an octave while two other pitches keep sounding', () => {
  const rate = 48000
  const audio = Float32Array.from({ length: rate * 1.4 }, (_, i) => {
    const time = i / rate - 0.2
    if (time < 0 || time >= 1) return 0
    const wave = (midi: number) => Math.sin(2 * Math.PI * 440 * 2 ** ((midi - 69) / 12) * time)
    const bass = time < 0.5 ? wave(48) : 0.6 * wave(60) + wave(72)
    return 0.1 * (bass + wave(52) + wave(55) + 0.7 * wave(67))
  })
  assert.equal(humText(analyse(audio, rate), 120, 4, 8), '[C3 E3 G3]:4 [-E3 -G3 C4]:4')
})

test('adding, changing and releasing other keys never restrikes a sustained note', () => {
  const tones = [
    { midi: 60, start: 0, end: 3.25 },
    { midi: 64, start: 0.5, end: 1 },
    { midi: 65, start: 1, end: 1.5 },
    { midi: 67, start: 2, end: 3.25 },
  ]
  const text = humText(tones, 120, 4, 8)
  assert.equal(text, 'C4:4 [-C4 E4]:4 [-C4 F4]:4 [-C4]:4 | [-C4 G4]:2 -:8')
  const notes = parseMelody({ text, bpm: 120, beats: 4, division: 8 })
  assert.deepEqual(
    notes.map(({ midi, start, duration }) => ({ midi, start, end: start + duration })),
    tones,
  )
})

test('a briefly missed pitch stays connected while a separate attack can repeat over a held note', () => {
  const frames = Array.from({ length: 50 }, (_, i) => ({
    time: i / 50,
    midi: i >= 21 && i < 25 ? 60 : i >= 10 && i < 13 ? 64 : [60, 64],
  }))
  const text = humText(humTones(frames), 120, 4, 8)
  const notes = parseMelody({ text, bpm: 120, beats: 4, division: 8 })
  assert.deepEqual(
    notes.map((n) => [n.midi, n.start, n.duration]),
    [
      [60, 0, 1],
      [64, 0, 0.5],
      [64, 0.5, 0.5],
    ],
  )
})

test('small onset differences, a short dropout and a barline keep one sustained chord', () => {
  const frames = Array.from({ length: 113 }, (_, i) => ({
    time: i / 50,
    midi: i < 2 || i === 40 || i === 41 ? [64, 67] : [60, 64, 67],
  }))
  const text = humText(humTones(frames), 120, 4, 16)
  assert.equal(text, '[C4 E4 G4]:1 | -:8')
  const parsed = parseMelody({ text, bpm: 120, beats: 4, division: 16 })
  assert.deepEqual(
    parsed.map((n) => n.duration),
    [2.25, 2.25, 2.25],
  )
})

test('the microphone detector rejects broadband noise and does not transcribe overtones as chords', () => {
  const rate = 48000
  let seed = 123
  const noise = Float32Array.from({ length: rate * 2 }, () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647 - 0.5
  })
  assert.deepEqual(analyse(noise, rate), [])
  assert.deepEqual(analyse(noise.fill(0.1), rate), [])
  const audio = Float32Array.from({ length: rate }, (_, i) => {
    const phase = (2 * Math.PI * 220 * i) / rate
    return 0.02 * Math.sin(phase) + 0.1 * Math.sin(phase * 2) + 0.04 * Math.sin(phase * 3)
  })
  assert.deepEqual(
    analyse(audio, rate).map((n) => n.midi),
    [57],
  )
})

test('voice pitch follows the fundamental at common microphone sample rates', () => {
  for (const rate of [16000, 44100, 48000, 96000]) {
    for (const midi of [40, 48, 54, 60, 69, 72, 79, 84]) {
      const found = voicePitch(tone(midi, rate), rate)
      assert.ok(found !== null && Math.abs(found - midi) < 0.2, `${rate} Hz, note ${midi} detected as ${found}`)
    }
  }
})

test('a stronger second harmonic does not displace a weak fundamental by one octave', () => {
  const rate = 48000
  for (const midi of [45, 52, 57, 60, 69]) {
    const hz = 440 * 2 ** ((midi - 69) / 12)
    const signal = Float32Array.from({ length: 4096 }, (_, i) => {
      const phase = (2 * Math.PI * hz * i) / rate
      return 0.02 * Math.sin(phase) + 0.1 * Math.sin(phase * 2)
    })
    const found = voicePitch(signal, rate)
    assert.ok(found !== null && Math.abs(found - midi) < 0.2, `note ${midi} detected as ${found}`)
  }
})

test('wide vibrato and a brief octave glitch stay on pitch without losing a half step', () => {
  const frames = Array.from({ length: 100 }, (_, i) => ({
    time: i / 50,
    midi: (i < 50 ? 60 : 61) + 0.83 * Math.sin((2 * Math.PI * i) / 10) + (i === 25 ? 12 : 0),
  }))
  assert.deepEqual(
    humTones(frames).map((n) => n.midi),
    [60, 61],
  )
})

test('short articulation gaps separate repeated notes without adding a rest', () => {
  const frames = Array.from({ length: 50 }, (_, i) => ({
    time: i / 50,
    midi: i >= 21 && i < 25 ? null : 60,
  }))
  assert.equal(humText(humTones(frames), 120, 4, 8), 'C4:4 C4:4')
})

test('quiet dips in a sustained sound do not repeat a key, but silence separates attacks', () => {
  const rate = 48000
  const transcribe = (dip: number, harmony: boolean) => {
    const audio = Float32Array.from({ length: rate * 1.4 }, (_, i) => {
      const time = i / rate - 0.2
      if (time < 0 || time >= 1) return 0
      const quiet = time >= 0.38 && time < 0.5
      const voice = (quiet ? dip : 0.05) * Math.sin(2 * Math.PI * time * 261.63)
      return voice + (harmony ? 0.1 * Math.sin(2 * Math.PI * time * 329.63) : 0)
    })
    const text = humText(analyse(audio, rate), 120, 4, 8)
    return parseMelody({ text, bpm: 120, beats: 4, division: 8 })
      .filter((n) => n.midi === 60)
      .map((n) => n.start)
  }
  assert.deepEqual(transcribe(0.002, false), [0])
  assert.deepEqual(transcribe(0, false), [0, 0.5])
  assert.deepEqual(transcribe(0.014, true), [0])
  assert.deepEqual(transcribe(0, true), [0, 0.5])
})

test('a short breath can be a sixteenth rest without forcing an eighth rest', () => {
  const notes = [
    { start: 0, end: 0.36, midi: 60 },
    { start: 0.5, end: 0.75, midi: 60 },
    { start: 1, end: 1.5, midi: 62 },
  ]
  assert.equal(humText(notes, 120, 4, 8), 'C4:4 C4:8 R:8 D4:4')
  assert.equal(humText(notes, 120, 4, 16), 'C4:8. R:16 C4:8 R:8 D4:4')
})

test('a steady small tempo mismatch does not insert extra beats into an even phrase', () => {
  for (const spacing of [0.475, 0.525]) {
    const notes = Array.from({ length: 12 }, (_, i) => ({
      start: i * spacing,
      end: (i + 1) * spacing,
      midi: 60 + 2 * (i % 2),
    }))
    const text = humText(notes, 120, 4, 8)
    assert.equal(text, 'C4:4 D4:4 C4:4 D4:4 | C4:4 D4:4 C4:4 D4:4 | C4:4 D4:4 C4:4 D4:4')
  }
})

test('a softly sung phrase with vibrato and background noise survives analysis and quantization', () => {
  const rate = 48000
  const audio = new Float32Array(rate * 3)
  let phase = 0
  const phrase = [null, 55, 57, 59, 60, null]
  for (let i = 0; i < audio.length; i++) {
    const time = i / rate
    const midi = phrase[Math.floor(time * 2)]
    audio[i] = 0.002 * Math.sin(2 * Math.PI * time * 60)
    if (midi === null) continue
    const vibrato = 0.35 * Math.sin(2 * Math.PI * time * 5)
    const hz = 440 * 2 ** ((midi + vibrato - 69) / 12)
    phase += (2 * Math.PI * hz) / rate
    const gain = Math.min(1, (time % 0.5) * 25, (0.5 - (time % 0.5)) * 25)
    audio[i] += gain * (0.025 * Math.sin(phase) + 0.04 * Math.sin(phase * 2))
  }
  const frames: PitchFrame[] = []
  for (let i = 4096; i < audio.length; i += rate / 50) {
    frames.push({ time: i / rate, midi: voicePitch(audio.subarray(i - 4096, i), rate) })
  }
  assert.equal(humText(humTones(frames), 120, 4, 8), 'G3:4 A3:4 B3:4 C4:4')
  assert.equal(humText(analyse(audio, rate), 120, 4, 8), 'G3:4 A3:4 B3:4 C4:4')
})

test('silence, DC, unpitched noise and a brief transient do not create notes', () => {
  let seed = 123
  const noise = Float32Array.from({ length: 4096 }, () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647 - 0.5
  })
  assert.equal(voicePitch(noise, 48000), null)
  assert.equal(voicePitch(noise.fill(0), 48000), null)
  assert.equal(voicePitch(noise.fill(0.1), 48000), null)
  assert.deepEqual(
    humTones([
      { time: 0, midi: null },
      { time: 0.02, midi: 60 },
    ]),
    [],
  )
  assert.equal(humText([], 120, 4, 8), '')
})

test('humming suppresses jitter and short dropouts, preserves rests and separate attacks', () => {
  const frames: PitchFrame[] = []
  function sing(count: number, note: number | null) {
    for (let i = 0; i < count; i++) {
      frames.push({ time: frames.length / 50, midi: note === null ? null : note + 0.3 * Math.sin(i * 0.6) })
    }
  }
  sing(40, null)
  sing(10, 60)
  sing(2, null)
  sing(13, 60)
  sing(25, 62)
  sing(25, null)
  sing(12, 62)
  sing(13, 64)
  sing(10, null)
  const notes = humTones(frames)
  assert.equal(humText(notes, 120, 4, 8), 'C4:4 D4:4 R:4 D4:8 E4:8')
})

test('hummed notes split and tie at the selected bar length on either grid', () => {
  for (const { beats, beatUnit, quarters } of textMeters) {
    for (const division of [8, 16] as const) {
      const end = (beats * 2) / beatUnit + 0.25
      const text = humText([{ midi: 60, start: 0, end }], 120, quarters, division)
      assert.ok(text.endsWith('| -:8'), text)
      const notes = parseMelody({ text, beats, beatUnit, bpm: 120, division })
      assert.equal(notes.length, 1)
      assert.equal(notes[0].duration, end)
    }
  }
})

test('quantized notes round-trip through the melody parser with ties across bar lines', () => {
  const tones = [
    { start: 2, end: 2.75, midi: 61 },
    { start: 2.75, end: 4.125, midi: 64 },
  ]
  for (const beats of [2, 3, 4]) {
    const text = humText(tones, 120, beats, 16)
    assert.match(text, /\| -:/)
    const notes = parseMelody({ text, beats, bpm: 120, division: 4 })
    assert.deepEqual(
      notes.map((n) => [n.midi, n.start, n.duration]),
      [
        [61, 0, 0.75],
        [64, 0.75, 1.375],
      ],
    )
  }
})
