import assert from 'node:assert/strict'
import test from 'node:test'
import {
  melodyPrompt,
  melodyRequests,
  parseMelody,
  scoreMeter,
  textLimit,
  textMeters,
  textPreview,
} from '../src/lessonText'
import { beginning, cueGroups, lesson, playback, strike } from '../src/pianoLesson'

const parse = (text: string, bpm = 60, beats = 4, division = 4) => parseMelody({ text, bpm, beats, division })

test('partial chord ties preserve the attack, velocity and highlights without adding practice keys', () => {
  const text = '[도@72 미]:2 [-도 파]:2 | [-C4]:4 -:4 C4:2'
  const song = textPreview({ text, bpm: 60, beats: 4, division: 4 })
  assert.deepEqual(
    song.notes.map((n) => [n.midi, n.start, n.duration]),
    [
      [60, 0, 6],
      [64, 0, 2],
      [65, 2, 2],
      [60, 6, 2],
    ],
  )
  assert.equal(song.notes[0].velocity, 72 / 127)
  assert.deepEqual(cueGroups(song), [[60, 64], [65], [60]])
  const attacks: number[] = []
  const play = playback(song, (n) => attacks.push(n.midi))
  assert.deepEqual(play(0), [60, 64])
  assert.deepEqual(play(2), [60, 65])
  assert.deepEqual(play(4), [60])
  assert.deepEqual(play(6), [60])
  assert.deepEqual(attacks, [60, 64, 65, 60])
  assert.deepEqual(
    song.cues.map((c) => text.slice(c.from, c.to)),
    ['[도@72 미]:2', '[-도 파]:2', '[-C4]:4', '-:4', 'C4:2'],
  )
})

test('only pitches sounding at the boundary may be tied, with no new velocity or duplicate', () => {
  for (const text of [
    '[-C4]',
    'D4 [-C4]',
    'C4 R [-C4]',
    'C4:4 | [-C4]',
    '[C4:8 E4:4] [-C4]',
    'C4 [-C4@80]',
    'C4 [-C4 C4]',
    '[C4 E4 G4] [-C]',
  ]) {
    assert.throws(() => parse(text), text)
  }
  assert.deepEqual(
    parse('C4 [-C4:8 E4:4] -').map((n) => n.duration),
    [1.5, 2],
  )
})

test('preview locates consecutive notes, chords, ties and rests in the original text on every repeat', () => {
  const text = '  (도도, [시♭3 미4:8]:4@80 - |\n F♯4:2 쉼:2)*2'
  const song = textPreview({ text, bpm: 60, beats: 4, division: 4 })
  const expected = [
    ['도', 0, 1],
    ['도', 1, 2],
    ['[시♭3 미4:8]:4@80', 2, 3],
    ['-', 3, 4],
    ['F♯4:2', 4, 6],
    ['쉼:2', 6, 8],
  ]
  const spans = song.cues.map(({ from, to, start, end }) => [text.slice(from, to), start, end])
  assert.deepEqual(spans.slice(0, 6), expected)
  assert.deepEqual(
    spans.slice(6),
    expected.map(([value, start, end]) => [value, Number(start) + 8, Number(end) + 8]),
  )
  assert.deepEqual(song.cues.map((c) => c.from).slice(0, 2), [3, 4])
  assert.equal(song.cues[0].from, song.cues[6].from)
  const paint = playback(song, () => {})
  assert.deepEqual(paint(15), [])
  assert.equal(paint(16), null)
})

test('text cues respect bar padding, longest chord voice and nested repeats', () => {
  const text = '([C4:2 E4:8] | (솔:8)*2)*2'
  const song = textPreview({ text, bpm: 120, beats: 3, division: 8 })
  assert.deepEqual(
    song.cues.map(({ start, end }) => [start, end]),
    [
      [0, 1],
      [1.5, 1.75],
      [1.75, 2],
      [3, 4],
      [4.5, 4.75],
      [4.75, 5],
    ],
  )
})

test('AI requests share the syntax, keep drafts private and distinguish full scores from melody only', () => {
  const score = { bpm: 90, beats: 4, division: 4, text: 'F#3:8@36' }
  const prompts = new Map(melodyRequests.map((request) => [request.label, melodyPrompt(score, request)]))
  const syntax = prompts.get('문법만 복사')!
  assert.match(syntax, /^JustPlay 피아노 따라 치기 입력 문법/)
  assert.doesNotMatch(syntax, /출력하세요/)
  assert.equal(prompts.size, melodyRequests.length)
  assert.equal(new Set(prompts.values()).size, melodyRequests.length)
  for (const prompt of prompts.values()) {
    assert.ok(prompt.endsWith(syntax))
    assert.ok(!prompt.includes(score.text))
  }
  const original = melodyPrompt(score)
  assert.equal(original, prompts.get('원곡 그대로 채보'))
  assert.match(original, /화음과 반복 순서를 보존/)
  assert.match(original, /추측하지 말고/)
  assert.doesNotMatch(original, /한 번에 한 음씩/)
  assert.match(prompts.get('주선율만 추출')!, /한 번에 한 음씩/)
  assert.match(prompts.get('이어서 작곡')!, /새 구간만 출력/)
})

test('AI instructions include the selected settings and a playable two-bar example without draft notes', () => {
  for (const { beats, beatUnit } of textMeters) {
    for (const division of [2, 4, 8, 16, 32]) {
      const score = { bpm: 105, beats, beatUnit, division, text: 'F#3:8@36' }
      const prompt = melodyPrompt(score)
      assert.ok(prompt.includes(`105 BPM, ${beats}/${beatUnit}박자, 기본 길이 ${division}분음표`))
      assert.ok(!prompt.includes(score.text))
      const bars = prompt.trim().split('\n').at(-1)!.split('|')
      assert.equal(bars.length, 2)
      for (const bar of bars) {
        const last = parseMelody({ ...score, text: bar, bpm: 60 }).at(-1)!
        assert.equal(last.start + last.duration, (beats * 4) / beatUnit)
      }
    }
  }
})

test('meter controls bar padding and full-bar notes without changing the quarter-note tempo', () => {
  for (const [beats, beatUnit, quarters, pulses] of [
    [2, 2, 4, 2],
    [3, 8, 1.5, 3],
    [6, 8, 3, 2],
    [9, 8, 4.5, 3],
    [12, 8, 6, 4],
  ]) {
    const score = { text: '도:4 | 미 | 솔:8', bpm: 120, beats, beatUnit, division: 16 }
    assert.equal(scoreMeter(score).pulses, pulses)
    assert.deepEqual(
      parseMelody(score).map((note) => [note.start, note.duration]),
      [
        [0, 0.5],
        [quarters / 2, quarters / 2],
        [quarters, 0.25],
      ],
    )
  }
  const legacy = { text: '도 | 솔', bpm: 60, beats: 3, division: 8 }
  assert.deepEqual(parseMelody(legacy), parseMelody({ ...legacy, beatUnit: 4 }))
  assert.throws(() => parseMelody({ ...legacy, beatUnit: 2 }))
  assert.throws(() => parseMelody({ ...legacy, beats: 6 }))
})

test('quick entry accepts Korean and English pitches and preserves tempo, rests, ties and velocity', () => {
  const notes = parse('도레미 - | 파#4:8 쉼:8 시♭4:4.@72', 120)
  assert.deepEqual(notes, parse('C4 D4 E4 - | F♯4:8 R:8 Bb4:4.@72', 120))
  assert.deepEqual(
    notes.map((n) => [n.midi, n.start, n.duration]),
    [
      [60, 0, 0.5],
      [62, 0.5, 0.5],
      [64, 1, 1],
      [66, 2, 0.25],
      [70, 2.5, 0.75],
    ],
  )
  assert.equal(notes[0].velocity, 96 / 127)
  assert.equal(notes.at(-1)!.velocity, 72 / 127)
  assert.deepEqual(
    parse('도3 도5 C-1 G9').map((n) => n.midi),
    [48, 72, 0, 127],
  )
})

test('handwritten chord groups count once, preserve separate lengths and work through lesson completion', () => {
  const notes = parse('([도미솔]:8@100 R:8 솔:4@75)*2 | [C4:2 E4:4@72 G4:8]@90 A4:4 쉼:4')
  const groups = cueGroups(lesson('화음', notes))
  assert.deepEqual(groups, [[60, 64, 67], [67], [60, 64, 67], [67], [60, 64, 67], [69]])
  assert.deepEqual(
    notes.slice(-4).map((n) => [n.start, n.duration, Math.round(n.velocity * 127)]),
    [
      [4, 2, 90],
      [4, 1, 72],
      [4, 0.5, 90],
      [6, 1, 96],
    ],
  )
  assert.equal(groups.flat().reduce((state, n) => strike(groups, state, n), beginning).index, groups.length)
  assert.deepEqual(
    parse('[도:4 미:8 솔:4] -').map((n) => n.duration),
    [2, 0.5, 2],
  )
})

test('measure boundaries, chord symbols and nested repeats respect meter and default note length', () => {
  const chords = parse('(Cmaj7 | G7)*2', 60, 3, 8)
  assert.deepEqual(
    chords.map((n) => n.start),
    [0, 0, 0, 0, 3, 3, 3, 3, 6, 6, 6, 6, 9, 9, 9, 9],
  )
  assert.ok(chords.every((n) => n.duration === 3))
  assert.deepEqual(
    parse('((도레)*2 쉼)*2', 60, 4, 8).map((n) => n.start),
    [0, 0.5, 1, 1.5, 2.5, 3, 3.5, 4],
  )
  assert.deepEqual(
    parse('도 레 | 미 파', 60, 3).map((n) => n.start),
    [0, 1, 3, 4],
  )
  assert.deepEqual(
    parse('G/B').map((n) => n.midi),
    [59, 67, 74],
  )
})

test('invalid or excessively expanded input cannot produce a practice song', () => {
  for (const text of [
    '',
    '쉼 R:4',
    '도@128',
    '솔:3',
    '[C4 C4]',
    '[도 R]',
    '[미',
    '도@',
    '(도)*129',
    '((도)*128)*128',
    '도'.repeat(textLimit + 1),
    'C10',
    'A9',
    '없는음',
  ]) {
    assert.throws(() => parse(text), text.slice(0, 40))
  }
  for (const bpm of [0, NaN, 20.1, 301]) assert.throws(() => parse('도', bpm))
})
