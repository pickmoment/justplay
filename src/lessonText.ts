// Adapted from MidiPad's quick entry parser and chord symbols (core/music).
import type { PerformanceNote } from './midi'
import { lesson, type TextCue } from './pianoLesson'

export type TextScore = {
  text: string
  bpm: number
  beats: number
  beatUnit?: number
  division: number
}

// Older scores store only the numerator. Playback and note lengths use quarter notes throughout.
function meter(beats: number, beatUnit: number, example: string) {
  return {
    beats,
    beatUnit,
    label: `${beats}/${beatUnit}`,
    quarters: (beats * 4) / beatUnit,
    pulses: beatUnit === 8 && beats >= 6 ? beats / 3 : beats,
    example,
  }
}

export const textMeters = [
  meter(2, 2, 'C4:2 E4:4 G4:4 | D4:2 C4:2'),
  meter(2, 4, 'C4:8 D4:8 E4:4 | D4:4. C4:8'),
  meter(3, 4, 'C4:8 D4:8 E4:4 G4:4 | D4:4. E4:8 C4:4'),
  meter(4, 4, 'C4:8 D4:8 E4:4 G4:4 E4:4 | D4:4. E4:8 C4:2'),
  meter(3, 8, 'C4:8 D4:8 E4:8 | C4:4.'),
  meter(6, 8, 'C4:8 D4:8 E4:8 G4:4. | E4:4 D4:8 C4:4.'),
  meter(9, 8, 'C4:8 D4:8 E4:8 G4:4. E4:4. | F4:4 D4:8 E4:4 D4:8 C4:4.'),
  meter(12, 8, 'C4:8 D4:8 E4:8 G4:4. A4:4. G4:4. | F4:4 E4:8 D4:4. C4:2.'),
]

export function scoreMeter({ beats, beatUnit = 4 }: Pick<TextScore, 'beats' | 'beatUnit'>) {
  const selected = textMeters.find((m) => m.beats === beats && m.beatUnit === beatUnit)
  if (!selected) throw Error('박자를 확인하세요.')
  return selected
}

export const textLimit = 6000
const phraseLimit = 10000

export const melodyRequests = [
  {
    label: '원곡 그대로 채보',
    hint: 'AI에 곡명과 버전, 원본 악보나 음원을 함께 보내세요.',
    instruction:
      '지정한 버전의 원곡을 별도 구간 지정이 없으면 처음부터 끝까지 그대로 채보해 주세요. 원래 조성, 옥타브, 리듬, 쉼표, 화음과 반복 순서를 보존하세요. 임의로 이조하거나 쉽게 바꾸거나 일부를 생략하지 마세요. 원본을 확인할 수 없으면 추측하지 말고 악보나 음원을 요청하세요. 원곡과 편집기 설정이 다르거나 문법으로 정확히 표현할 수 없는 부분이 있으면 먼저 알려 주고 처리 방법을 확인하세요.',
  },
  {
    label: '주선율만 추출',
    hint: 'AI에 원곡 자료와 따라 칠 파트나 구간을 알려 주세요.',
    instruction:
      '제공한 곡에서 지정한 파트의 주선율만 한 번에 한 음씩 채보해 주세요. 반주와 화성은 빼고 선율의 음높이, 리듬, 쉼표와 반복은 원곡대로 유지하세요. 원본을 확인할 수 없거나 선율이 불분명하면 먼저 자료나 파트를 확인하세요.',
  },
  {
    label: '쉽게 편곡',
    hint: '원곡과 함께 난이도, 사용할 손과 음역을 알려 주세요.',
    instruction:
      '제공한 원곡을 따라 치기 쉽게 편곡해 주세요. 주선율과 곡의 특징적인 리듬을 살리고 빠른 꾸밈음과 큰 도약은 줄이세요. 별도 요청이 없으면 한 손으로 한 음씩 연주할 수 있게 해 주세요.',
  },
  {
    label: '새 멜로디 작곡',
    hint: '원하는 분위기, 장르, 마디 수를 덧붙이세요.',
    instruction:
      '요청한 분위기와 길이에 맞춰 새로운 멜로디를 작곡해 주세요. 짧은 주제를 반복하고 변주해 자연스럽게 마무리하세요. 별도 요청이 없으면 한 번에 한 음씩 연주하는 8마디 곡으로 작성하세요.',
  },
  {
    label: '연습곡 만들기',
    hint: '연습할 음계, 리듬, 손가락 움직임 등을 알려 주세요.',
    instruction:
      '지정한 연주 기술을 익힐 수 있는 짧은 연습곡을 만들어 주세요. 첫 두 마디에 핵심 동작을 넣고 반복하면서 한 번에 한 요소씩 난이도를 높이세요. 연습 목표가 없으면 먼저 물어보세요.',
  },
  {
    label: '이어서 작곡',
    hint: '기존 멜로디를 AI에 따로 붙여넣고 추가할 길이를 알려 주세요.',
    instruction:
      '제공한 멜로디의 조성, 박자, 리듬과 분위기를 이어 받아 다음 구간을 작곡해 주세요. 기존 멜로디 뒤에 바로 붙일 새 구간만 출력하세요. 기존 멜로디가 없으면 먼저 요청하세요.',
  },
  {
    label: '악보 오류 수정',
    hint: '멜로디와 편집기에 표시된 오류를 AI에 함께 보내세요.',
    instruction:
      '제공한 JustPlay 악보에서 문법 오류와 마디별 박자 오류를 찾아 최소한으로 고쳐 주세요. 원래 음악을 최대한 보존하고 수정된 악보 전체를 출력하세요. 악보가 없거나 의도가 불분명하면 먼저 확인하세요.',
  },
  {
    label: '문법만 복사',
    hint: '입력 규칙과 예시를 붙여넣고 원하는 요청을 직접 적으세요.',
    instruction: '',
  },
]

export function melodyPrompt(score: Omit<TextScore, 'text'>, request = melodyRequests[0]) {
  const { bpm, division } = score
  const { label, quarters, example } = scoreMeter(score)
  const tempo = Number.isInteger(bpm) && bpm >= 20 && bpm <= 300 ? `${bpm} BPM, ` : ''
  const task = request.instruction
    ? `${request.instruction}
필요한 확인이 끝나면 JustPlay 멜로디 입력란에 붙여넣을 악보 텍스트만 출력하세요. 제목, 설정, 설명, 마디 번호, 코드 블록 표시는 빼세요.

`
    : ''
  return `${task}JustPlay 피아노 따라 치기 입력 문법
현재 편집기 설정은 ${tempo}${label}박자, 기본 길이 ${division}분음표입니다. BPM과 아래 길이 설명은 4분음표 기준입니다. 한 마디 길이는 4분음표 ${quarters}개에 해당합니다.

- 음표는 공백으로 구분하고 마디 사이에는 세로줄(|)을 넣으세요. 줄바꿈은 공백과 같습니다. 각 마디의 박자 합을 확인하세요.
- 한글 계이름은 도 레 미 파 솔 라 시 순서이며 옥타브를 생략하면 4입니다. 영문 단음에는 C4 D4 E4처럼 옥타브를 꼭 붙이세요. 도4와 C4는 가운데 도입니다. 음역은 C-1부터 G9까지이고 반음은 파#4, Bb4처럼 씁니다.
- 음 뒤에 :1, :2, :4, :8, :16, :32, :64, :128 중 하나를 붙여 길이를 표시하세요. 4분음표(C4:4)는 1박, 8분음표(D4:8)는 반 박입니다. 숫자 뒤에 점을 붙이면 길이가 1.5배가 됩니다. 점4분음표(E4:4.)는 1.5박입니다.
- 길이를 생략하면 기본 길이를 씁니다. 여러 마디로 나눈 악보에서 한 마디에 음이나 화음 하나만 쓰고 길이를 생략하면 한 마디 전체를 채웁니다. 혼동을 피하려면 길이를 명시하세요.
- 세기는 길이 뒤에 @1부터 @127까지 붙일 수 있습니다. 기본은 96이며 C4:8@80처럼 씁니다.
- 쉼표는 R 또는 쉼으로 쓰고 앞 음을 연장할 때는 하이픈(-)을 쓰세요. R:8은 반 박 쉬고, C4:4 -:4는 도를 두 박 동안 유지합니다. 쉼표와 연장에는 세기를 붙이지 마세요.
- 화음은 [C4 E4 G4]:2처럼 대괄호에 서로 다른 음을 넣습니다. [C4:2 E4:4 G4:8]처럼 길이가 다르면 가장 긴 음이 끝난 뒤 다음 음을 칩니다. C, Am7, G/B 같은 코드 이름도 쓸 수 있습니다. 음높이와 코드가 혼동될 때는 화음을 대괄호로 풀어 쓰세요.
- 화음 중 일부 음만 이어질 때는 대괄호 안에서 해당 음 앞에 하이픈을 붙이세요. [C4 E4]:4 [-C4 F4]:4는 도를 두 박 동안 유지하며 둘째 박에 미를 떼고 파를 칩니다. 이어지는 음에는 세기를 붙이지 마세요.
- 반복은 (C4:8 D4:8)*2처럼 쓰세요. 횟수는 1~128, 중첩은 8단계까지입니다.
- 한 곡은 ${textLimit}자 이내로 쓰고 반복과 화음을 모두 펼친 음표 수는 ${phraseLimit}개 이내로 맞추세요.

현재 박자에 맞춘 두 마디 예시
${example}`
}

const syllables = '도레미파솔라시'
const diatonic = [0, 2, 4, 5, 7, 9, 11]
const mod12 = (n: number) => ((n % 12) + 12) % 12
const intervals = new Map<string, number[]>([
  ['', [0, 4, 7]],
  ['maj', [0, 4, 7]],
  ['m', [0, 3, 7]],
  ['min', [0, 3, 7]],
  ['dim', [0, 3, 6]],
  ['aug', [0, 4, 8]],
  ['5', [0, 7]],
  ['6', [0, 4, 7, 9]],
  ['m6', [0, 3, 7, 9]],
  ['7', [0, 4, 7, 10]],
  ['maj7', [0, 4, 7, 11]],
  ['m7', [0, 3, 7, 10]],
  ['dim7', [0, 3, 6, 9]],
  ['m7b5', [0, 3, 6, 10]],
  ['9', [0, 4, 7, 10, 14]],
  ['maj9', [0, 4, 7, 11, 14]],
  ['m9', [0, 3, 7, 10, 14]],
  ['11', [0, 4, 7, 10, 14, 17]],
  ['maj11', [0, 4, 7, 11, 14, 17]],
  ['m11', [0, 3, 7, 10, 14, 17]],
  // In major and dominant 13ths, omit the 11th against the major third.
  ['13', [0, 4, 7, 10, 14, 21]],
  ['maj13', [0, 4, 7, 11, 14, 21]],
  ['m13', [0, 3, 7, 10, 14, 17, 21]],
  ['69', [0, 4, 7, 9, 14]],
  ['m69', [0, 3, 7, 9, 14]],
  ['7b5', [0, 4, 6, 10]],
  ['7#5', [0, 4, 8, 10]],
  ['7b9', [0, 4, 7, 10, 13]],
  ['7#9', [0, 4, 7, 10, 15]],
  ['7#11', [0, 4, 7, 10, 18]],
  ['maj7#11', [0, 4, 7, 11, 18]],
  ['7sus4', [0, 5, 7, 10]],
  ['9sus4', [0, 5, 7, 10, 14]],
  ['sus4', [0, 5, 7]],
  ['sus2', [0, 2, 7]],
  ['add9', [0, 4, 7, 14]],
  ['madd9', [0, 3, 7, 14]],
  ['add11', [0, 4, 7, 17]],
])

const normalize = (text: string) => text.replaceAll('♯', '#').replaceAll('♭', 'b')
function semitones(letter: string, accidental: string) {
  const index = syllables.includes(letter) ? syllables.indexOf(letter) : 'CDEFGAB'.indexOf(letter.toUpperCase())
  return diatonic[index] + (accidental === '#' ? 1 : accidental === 'b' ? -1 : 0)
}
function checked(n: number) {
  if (!Number.isInteger(n) || n < 0 || n > 127) throw Error('음높이는 C-1부터 G9까지 입력할 수 있어요.')
  return n
}

function chordPitches(symbol: string): number[] {
  const m = normalize(symbol.trim()).match(/^([A-Ga-g])([b#]?)([^/]*)(?:\/([A-Ga-g])([b#]?))?$/)
  const shape = m && intervals.get(m[3].replace(/^M(?=\d|$)/, 'maj').toLowerCase())
  if (!m || !shape) throw Error(`지원하지 않는 코드예요. “${symbol}”`)
  const root = 60 + semitones(m[1], m[2])
  const pitches = shape.map((n) => root + n)
  if (m[4]) {
    const bass = mod12(semitones(m[4], m[5]))
    const index = pitches.findIndex((n) => mod12(n) === bass)
    if (index > 0) pitches.splice(index, 1)
    if (index !== 0) pitches.unshift(pitches[0] - mod12(pitches[0] - bass))
  }
  return pitches.map(checked)
}

type Token = { value: string; from: number }

// Expand repeated sections while retaining offsets into the original text.
// A section spanning bars starts a fresh measure on each repetition.
function phraseTokens(text: string) {
  const matches = normalize(text).matchAll(/\[[^[\]()|*]*\][^\s,()[\]|*]*|[()[\]|*]|[^\s,()[\]|*]+/gu)
  const input = Array.from(matches, (m) => ({ value: m[0], from: m.index }))
  let pos = 0
  function sequence(depth: number): Token[] {
    if (depth > 8) throw Error('반복 구간은 8단계까지 겹칠 수 있어요.')
    const out: Token[] = []
    while (pos < input.length && input[pos].value !== ')') {
      const { value: token, from } = input[pos++]
      if (token === '(') {
        const body = sequence(depth + 1)
        if (input[pos++]?.value !== ')') throw Error('반복할 구간을 닫아 주세요. (도 레 미)*2')
        if (!body.some((t) => t.value !== '|')) throw Error('괄호 안에 반복할 음을 입력하세요.')
        const count = input[pos++]?.value === '*' ? (input[pos++]?.value ?? '') : ''
        if (!/^\d+$/.test(count) || +count < 1 || +count > 128)
          throw Error('반복 횟수는 1~128로 입력하세요. (도 레 미)*2')
        const separate =
          body.some((t) => t.value === '|') && body[0].value !== '|' && body.at(-1)?.value !== '|'
        for (let i = 0; i < +count; i++) {
          if (i && separate) out.push({ value: '|', from })
          if (out.length + body.length > phraseLimit)
            throw Error('반복 구간이 너무 길어요. 횟수를 줄여 주세요.')
          out.push(...body)
        }
      } else if (token === '[' || token === ']') {
        throw Error('동시에 연주할 음을 대괄호로 묶어 주세요. [도 미 솔]')
      } else if (token === '*') {
        throw Error('반복할 구간을 소괄호로 묶어 주세요. (도 레 미)*2')
      } else if (token.startsWith('[')) {
        out.push({ value: token, from })
      } else {
        let offset = from
        for (const value of splitSyllables(token)) {
          out.push({ value, from: offset })
          offset += value.length
        }
      }
      if (out.length > phraseLimit * 4) throw Error('입력한 구간이 너무 길어요.')
    }
    return out
  }
  const tokens = sequence(0)
  if (pos < input.length) throw Error('여는 소괄호가 빠졌어요.')
  if (tokens[0]?.value === '|') tokens.shift()
  if (tokens.at(-1)?.value === '|') tokens.pop()
  // Repeating a single very long bracket group should not allocate the
  // expanded string (or split all of its voices) before it is rejected.
  if (tokens.reduce((size, t) => size + t.value.length, 0) > 500000) throw Error('반복 구간이 너무 길어요.')
  return tokens
}

function splitSyllables(text: string, group = false) {
  return text
    .replace(group ? /(-?[도레미파솔라시쉼])/g : /([도레미파솔라시쉼])/g, ' $1')
    .split(/[\s,]+/)
    .filter(Boolean)
}

function readSymbol(token: string) {
  const [body, strength, ...extra] = token.split('@')
  if (strength !== undefined && (extra.length || !/^\d+$/.test(strength) || +strength < 1 || +strength > 127))
    throw Error('음 세기는 1~127로 입력하세요. C4:4@80')
  const parsed = body.match(/^([^:]*)(?::(1|2|4|8|16|32|64|128)(\.)?)?$/) ?? body.match(/^(R):(256)$/i)
  if (!parsed) throw Error('음 길이를 확인해 주세요. C4:8 또는 R:4.')
  const [, name, divisor, dot] = parsed
  return {
    name,
    length: divisor ? (4 / Number(divisor)) * (dot ? 1.5 : 1) : undefined,
    velocity: strength === undefined ? undefined : +strength,
  }
}

function pitchesFor(name: string, chordMode: boolean) {
  const pitch = name.match(/^([A-Ga-g도레미파솔라시])([b#]?)(-1|\d)?$/)
  if (pitch && (syllables.includes(pitch[1]) || (pitch[3] && !(chordMode && /[79]/.test(pitch[3])))))
    return [checked((Number(pitch[3] ?? 4) + 1) * 12 + semitones(pitch[1], pitch[2]))]
  return chordPitches(name)
}

const isRest = (name: string) => /^(r|쉼|\.)$/i.test(name)

export function textPreview(score: TextScore) {
  const cues: TextCue[] = []
  return { ...lesson('', parseMelody(score, cues)), cues }
}

export function parseMelody(score: TextScore, cues?: TextCue[]): PerformanceNote[] {
  const { text, bpm, division } = score
  if (text.length > textLimit) throw Error('한 곡에 6,000자까지 입력할 수 있어요.')
  if (!Number.isInteger(bpm) || bpm < 20 || bpm > 300) throw Error('빠르기는 20~300 BPM으로 입력하세요.')
  const { quarters } = scoreMeter(score)
  if (![2, 4, 8, 16, 32].includes(division)) throw Error('기본 길이를 확인하세요.')
  const seconds = 60 / bpm
  const measures: Token[][] = [[]]
  for (const token of phraseTokens(text)) {
    if (token.value === '|') measures.push([])
    else measures.at(-1)!.push(token)
  }
  // G7 is a dominant chord in a progression, an octave-7 pitch in a melody.
  const names = measures.map((tokens) => tokens.map((token) => token.value.split(/[:@]/, 1)[0]))
  const symbols = names.flat()
  const chordMode =
    symbols.some((s) => /^[A-Ga-g]/.test(s) && !/^[A-Ga-g][b#]?(-1|\d)$/.test(s)) ||
    (measures.length > 1 && symbols.every((s) => /^[A-Ga-g][b#]?[79]$/.test(s)))
  const notes: PerformanceNote[] = []
  let last: PerformanceNote[] = []
  let beat = 0
  for (const [index, measure] of measures.entries()) {
    const boundary = beat + quarters
    const fallback = measure.length === 1 && (measures.length > 1 || chordMode) ? quarters : 4 / division
    for (const { value: token, from } of measure) {
      const start = beat * seconds
      const to = from + token.length
      const group = token.startsWith('[')
      const close = token.indexOf(']')
      const outer = readSymbol(group ? token.slice(close + 1) : token)
      if (group && outer.name) throw Error('대괄호 뒤에는 길이와 세기만 붙일 수 있어요. [도 미 솔]:4@80')
      const length = outer.length ?? fallback
      if (!group && (outer.name === '-' || isRest(outer.name))) {
        if (outer.velocity !== undefined) throw Error('쉼표와 연장 기호에는 음 세기를 지정할 수 없어요.')
        beat += length
        cues?.push({ from, to, start, end: beat * seconds })
        if (outer.name === '-') {
          for (const n of last) n.duration = beat * seconds - n.start
        } else last = []
        continue
      }

      const groupParts = group ? splitSyllables(token.slice(1, close), true) : []
      if (groupParts.length > 128) throw Error('같은 시점에는 최대 128개 음높이만 사용할 수 있어요.')
      const voices = group ? groupParts.map((v) => readSymbol(v)) : [outer]
      if (!voices.length) throw Error('대괄호 안에 동시에 연주할 음을 입력하세요.')
      const sounding = new Set<number>()
      let longest = 0
      const previous = last
      last = []
      for (const voice of voices) {
        if (!voice.name || voice.name === '-' || isRest(voice.name))
          throw Error('대괄호 안에는 음표나 코드만 넣어 주세요.')
        const duration = voice.length ?? length
        const strength = voice.velocity ?? outer.velocity ?? 96
        longest = Math.max(longest, duration)
        const tied = group && voice.name.startsWith('-')
        const pitches = pitchesFor(tied ? voice.name.slice(1) : voice.name, !group && chordMode)
        if (tied && (pitches.length !== 1 || voice.velocity !== undefined))
          throw Error('이어지는 음은 세기 없이 한 음씩 적어 주세요. [-C4 F4]')
        for (const pitch of pitches) {
          if (sounding.has(pitch)) throw Error('같은 음높이가 대괄호 안에 두 번 들어갔어요.')
          sounding.add(pitch)
          if (tied) {
            const held = previous.find((n) => n.midi === pitch)
            if (!held) throw Error('바로 앞에서 울리던 음만 이어 줄 수 있어요. [C4 E4] [-C4 F4]')
            held.duration = (beat + duration) * seconds - held.start
            last.push(held)
            continue
          }
          if (notes.length >= phraseLimit) throw Error('한 번에 10,000개까지 입력할 수 있어요.')
          const note: PerformanceNote = {
            track: 'piano',
            part: '피아노',
            midi: pitch,
            start,
            duration: duration * seconds,
            velocity: strength / 127,
          }
          last.push(note)
          notes.push(note)
        }
      }
      beat += longest
      cues?.push({ from, to, start, end: beat * seconds })
      // A tie only extends voices still sounding at the group boundary.
      last = last.filter((n) => Math.abs(n.start + n.duration - beat * seconds) < 1e-8)
    }
    if (beat < boundary) last = []
    if (index < measures.length - 1) beat = Math.max(beat, boundary)
  }
  if (!notes.length) throw Error('음표나 코드를 입력해 주세요.')
  return notes
}
