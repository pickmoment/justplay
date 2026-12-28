import { chordName, restoreChords, type Chord } from './chords'
import { naturalRows, pianoKey } from './piano'
export { chordName, qualities, roots, type Chord } from './chords'

export const tuning = [40, 45, 50, 55, 59, 64]
// Slots index the user's saved chords. Layouts only change their keys and display order.
const standard = [...'ASDFGHJKCVBN'].map((key, slot) => ({ key, slot }))
const leftHand = [...'QWERASDFZXCV'].map((key, i) => ({ key, slot: i < 8 ? (i + 4) % 8 : i }))
export const chordLayout = (left: boolean) => (left ? leftHand : standard)
export const strokeKeys = (left: boolean) => (left ? 'JK' : 'ZX')
const handPreference = 'justplay.guitar.leftHand'
export function loadLeftHand() {
  try {
    return localStorage.getItem(handPreference) === 'true'
  } catch {
    return false
  }
}
export function saveLeftHand(enabled: boolean) {
  try {
    localStorage.setItem(handPreference, String(enabled))
  } catch {
    /* Keep the current layout for this session. */
  }
}
// Each hand covers four frets. Keep the letter rows aligned with the piano.
export const leadKeys = ['12347890', ...naturalRows]
const leadCharacters = leadKeys.join('')
export const stringSwitch = '5'
export const lastStringOffset = tuning.length - leadKeys.length
export function moveStrings(offset: number, key: 'G' | 'H' | typeof stringSwitch) {
  if (key === stringSwitch) return offset === 0 ? lastStringOffset : 0
  return Math.max(0, Math.min(lastStringOffset, offset + (key === 'G' ? -1 : 1)))
}
export function leadIndex(code: string, stringOffset: number) {
  const key = pianoKey(code)
  const index = key.length === 1 ? leadCharacters.indexOf(key) : -1
  return index < 0 ? -1 : index + stringOffset * 8
}
export const positions = [0, 5, 10]
export const arpPatterns = ['핑거스타일', '올라가기', '내려가기', '왕복']
export const arpDivisions = [2, 3, 4]
type Touch = 'full' | 'brush' | 'chop' | 'mute' | 'bass' | 'alternate'
type Rhythm = {
  name: string
  description: string
  beats: number[]
  directions: string
  accents: number[]
  touches: Touch[]
}
export const rhythms: Rhythm[] = [
  {
    name: '8비트',
    description: '첫 박은 묵직하게, 사이사이는 높은 줄만 가볍게 쓸어요.',
    beats: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5],
    directions: 'DUDUDUDU',
    accents: [1, 0.52, 0.91, 0.61, 0.79, 0.48, 0.98, 0.65],
    touches: ['full', 'brush', 'full', 'brush', 'full', 'brush', 'full', 'brush'],
  },
  {
    name: '포크',
    description: '중간에 한 번 쉬고, 업 스트로크로 다음 박을 당겨요.',
    beats: [0, 1, 1.5, 2.5, 3, 3.5],
    directions: 'DDUUDU',
    accents: [1, 0.87, 0.63, 0.78, 0.98, 0.51],
    touches: ['full', 'full', 'brush', 'brush', 'full', 'brush'],
  },
  {
    name: '셔플',
    description: '한 박을 길고 짧게 나누고 두 번째와 네 번째 박을 강조해요.',
    beats: [0, 2 / 3, 1, 1 + 2 / 3, 2, 2 + 2 / 3, 3, 3 + 2 / 3],
    directions: 'DUDUDUDU',
    accents: [0.87, 0.55, 1, 0.46, 0.79, 0.62, 0.99, 0.5],
    touches: ['full', 'brush', 'full', 'brush', 'full', 'brush', 'full', 'brush'],
  },
  {
    name: '한 방향',
    description: '같은 방향으로 네 번 치며 첫 박과 세 번째 박에 힘을 실어요.',
    beats: [0, 1, 2, 3],
    directions: 'DDDD',
    accents: [1, 0.61, 0.89, 0.56],
    touches: ['full', 'full', 'full', 'full'],
  },
  {
    name: '레게',
    description: '정박은 줄을 살짝 막고, 엇박에 짧고 또렷한 화음을 넣어요.',
    beats: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5],
    directions: 'DUDUDUDU',
    accents: [0.47, 0.92, 0.39, 1, 0.53, 0.87, 0.41, 0.99],
    touches: ['mute', 'chop', 'mute', 'chop', 'mute', 'chop', 'mute', 'chop'],
  },
  {
    name: '16비트 펑크',
    description: '16분음표 사이를 비우고 뮤트와 짧은 화음을 번갈아 쳐요.',
    beats: [0, 0.5, 0.75, 1, 1.5, 1.75, 2.25, 2.5, 3, 3.25, 3.75],
    directions: 'DDUDDUUDDUU',
    accents: [1, 0.42, 0.75, 0.94, 0.51, 0.84, 0.46, 0.78, 1, 0.41, 0.67],
    touches: ['chop', 'mute', 'brush', 'chop', 'mute', 'chop', 'mute', 'brush', 'chop', 'mute', 'brush'],
  },
  {
    name: '컨트리',
    description: '낮은 근음과 5도를 번갈아 짚고 그 사이에 화음을 넣어요.',
    beats: [0, 1, 1.5, 2, 3, 3.5],
    directions: 'DDUDDU',
    accents: [1, 0.89, 0.53, 0.93, 0.98, 0.62],
    touches: ['bass', 'chop', 'brush', 'alternate', 'chop', 'brush'],
  },
]
export type Direction = 'down' | 'up'
export function rhythmStep(rhythm: number, index: number, first: Direction, bpm: number) {
  const { beats, directions, accents, touches } = rhythms[rhythm]
  const i = index % beats.length
  const beat = Math.floor(index / beats.length) * 4 + beats[i]
  const direction: Direction = directions[i] === 'D' ? first : first === 'down' ? 'up' : 'down'
  return {
    direction,
    touch: touches[i],
    index,
    strength: accents[i],
    offset: (beat * 60) / bpm,
    gap: (((beats[i + 1] ?? 4) - beats[i]) * 60) / bpm,
  }
}
export const dynamics = [
  { name: '은은하게', depth: 0.5 },
  { name: '자연스럽게', depth: 1 },
  { name: '강조해서', depth: 1.3 },
]
export const accentPresets = [
  { name: '1·3박 강조', levels: [2, 0, 1, 0, 2, 0, 1, 0] },
  { name: '2·4박 강조', levels: [1, 0, 2, 0, 1, 0, 2, 0] },
  { name: '엇박 강조', levels: [1, 2, 1, 2, 1, 2, 1, 2] },
  { name: '고르게', levels: [1, 1, 1, 1, 1, 1, 1, 1] },
]
export const accentNames = ['약', '중', '강']
const accentStrength = [0.52, 0.76, 1]
export function beatAccent(levels: number[] | undefined, beat: number, rhythmAccent?: number) {
  // Group sixteenths in pairs, allowing a stroke up to an eighth of a beat early.
  const slot = ((Math.floor(beat * 2 + 0.25) % 8) + 8) % 8
  if (levels) return accentStrength[levels[slot]]
  return rhythmAccent ?? [1, 0.7, 0.83, 0.7, 0.93, 0.7, 0.83, 0.7][slot]
}
export type GuitarSettings = {
  autoStrum: boolean
  beatAccents?: number[]
  pattern: number
  division: number
  bpm: number
  rhythm: number
  dynamics: number
}
export const defaultGuitarSettings: GuitarSettings = {
  autoStrum: false,
  pattern: 0,
  division: 2,
  bpm: 96,
  rhythm: 0,
  dynamics: 1,
}
// Retain the original preference key so existing tempo and picking choices survive.
const arpPreference = 'justplay.guitar.arpeggio'
export function loadGuitarSettings(): GuitarSettings {
  try {
    const stored = JSON.parse(localStorage.getItem(arpPreference) ?? 'null')
    if (
      stored &&
      Number.isInteger(stored.pattern) &&
      arpPatterns[stored.pattern] &&
      arpDivisions.includes(stored.division) &&
      Number.isInteger(stored.bpm) &&
      stored.bpm >= 40 &&
      stored.bpm <= 240
    ) {
      const { beatAccents, ...saved } = stored
      const valid =
        Array.isArray(beatAccents) &&
        beatAccents.length === 8 &&
        beatAccents.every((n) => Number.isInteger(n) && n >= 0 && n < accentNames.length)
      return {
        ...saved,
        ...(valid ? { beatAccents } : {}),
        autoStrum: stored.autoStrum === true,
        dynamics:
          Number.isInteger(stored.dynamics) && dynamics[stored.dynamics]
            ? stored.dynamics
            : defaultGuitarSettings.dynamics,
        rhythm: Number.isInteger(stored.rhythm) && rhythms[stored.rhythm] ? stored.rhythm : 0,
      }
    }
  } catch {
    /* Use defaults. */
  }
  return defaultGuitarSettings
}
export function saveGuitarSettings(settings: GuitarSettings) {
  try {
    localStorage.setItem(arpPreference, JSON.stringify(settings))
  } catch {
    /* session only */
  }
}
export function arpeggio(strings: number[], pattern: number) {
  const open = strings.map((_, i) => i).filter((i) => strings[i] >= 0)
  if (pattern === 1) return open
  if (pattern === 2) return open.reverse()
  if (pattern === 3) return [...open, ...open.slice(1, -1).reverse()]
  if (open.length === 3) return [open[0], open[1], open[2], open[1]]
  const [low, mid, high] = open.slice(-3)
  return [open[0], low, mid, low, high, low, mid, low]
}
export const defaultBanks: Chord[][] = [
  [
    { root: 0, quality: '' },
    { root: 7, quality: '' },
    { root: 9, quality: 'm' },
    { root: 5, quality: '' },
    { root: 2, quality: 'm' },
    { root: 4, quality: 'm' },
    { root: 2, quality: '' },
    { root: 4, quality: '' },
    { root: 9, quality: '' },
    { root: 11, quality: 'm' },
    { root: 6, quality: 'm' },
    { root: 10, quality: '' },
  ],
  [
    { root: 0, quality: 'maj7' },
    { root: 7, quality: '7' },
    { root: 9, quality: 'm7' },
    { root: 5, quality: 'maj7' },
    { root: 2, quality: 'm7' },
    { root: 4, quality: 'm7' },
    { root: 2, quality: '7' },
    { root: 4, quality: '7' },
    { root: 9, quality: '7' },
    { root: 11, quality: 'm7' },
    { root: 6, quality: 'm7' },
    { root: 10, quality: 'maj7' },
  ],
]
const storageKey = 'justplay.guitar.chords'
export function restoreBanks(value: unknown): Chord[][] {
  if (!Array.isArray(value)) return defaultBanks
  return defaultBanks.map((defaults, i) => restoreChords(value[i], defaults))
}
export function loadBanks(): Chord[][] {
  try {
    return restoreBanks(JSON.parse(localStorage.getItem(storageKey) ?? 'null'))
  } catch {
    /* private browsing */
  }
  return defaultBanks
}
export function saveBanks(value: Chord[][]) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(value))
  } catch {
    /* session only */
  }
}

// Frets in physical strumming order, 6th to 1st. The shortened seventh
// voicings match the four-note chords in Midnight Groove.
const open: Record<string, string> = {
  C: 'x32010',
  G: '320003',
  Am: 'x02210',
  F: '133211',
  Dm: 'xx0231',
  Em: '022000',
  D: 'xx0232',
  E: '022100',
  Cmaj7: 'x3200x',
  G7: '320001',
  Am7: 'x02010',
  Fmaj7: 'xx3210',
  Dm7: 'x5321x',
  Em7: 'x7543x',
  D7: 'xx0212',
  E7: '020100',
  Dsus2: 'xx0230',
  Dsus4: 'xx0233',
}
const shapes: Record<Chord['quality'], [string, string]> = {
  '': ['022100', 'x02220'],
  m: ['022000', 'x02210'],
  '7': ['020100', 'x02020'],
  maj7: ['0x110x', 'x02120'],
  m7: ['020000', 'x02010'],
  sus2: ['0244xx', 'x02200'],
  sus4: ['022200', 'x02230'],
  '5': ['022xxx', 'x022xx'],
}
export function stringsFor(c: Chord, capo = 0) {
  const base = [(c.root + 8) % 12, (c.root + 3) % 12]
  const string = base[0] < base[1] ? 0 : 1
  const fixed = open[chordName(c)]
  const shape = fixed ?? shapes[c.quality][string]
  return [...shape].map((fret, i) =>
    fret === 'x' ? -1 : tuning[i] + Number(fret) + capo + (fixed ? 0 : base[string]),
  )
}
export type Motion = 'down' | 'up' | 'bass' | 'treble'
export type RhythmStep = ReturnType<typeof rhythmStep>

export function stroke(
  strings: number[],
  motion: Motion,
  velocity: number,
  spread: number,
  step?: RhythmStep,
  dynamicsIndex = 1,
  gesture = 0,
  accent = step?.strength ?? 1,
) {
  let order = strings.map((_, i) => i).filter((i) => strings[i] >= 0)
  const touch = step?.touch ?? 'full'
  const up = motion === 'up'
  const sweeping = up || motion === 'down'
  // A light return stroke only grazes the treble strings.
  if (touch === 'brush') order = order.slice((step?.strength ?? 1) < 0.55 ? -2 : -3)
  if (touch === 'chop') order = order.slice(-4)
  if (touch === 'mute') order = order.slice(-3)
  if (touch === 'bass' || touch === 'alternate') {
    const fifth = order.find((i) => strings[i] - strings[order[0]] === 7)
    order = [touch === 'alternate' ? (fifth ?? order[0]) : order[0]]
  }
  if (up) order.reverse()
  if (motion === 'bass') order = order.slice(0, 1)
  if (motion === 'treble') order = order.slice(-3)

  const depth = dynamics[dynamicsIndex].depth
  const strength = 1 - (1 - accent) * depth
  const attack = sweeping ? velocity + 0.42 * velocity * (1 - velocity) : velocity
  const clipped = touch === 'chop' || touch === 'mute'
  const light = touch === 'brush' || clipped
  const interval = spread * (up ? 0.76 : 1) * (light ? 0.71 : 1) * (1.35 - 0.52 * attack)
  const gapMs = (step?.gap ?? Infinity) * 1000
  const gate = clipped ? Math.min(touch === 'mute' ? 76 : 132, gapMs * 0.54) : light ? gapMs * 0.8 : undefined
  // The pick accelerates across the strings. Keep the first attack on the beat
  // and use a repeatable variation so a rescheduled chord keeps its feel.
  const phase = sweeping ? (gesture + (step?.index ?? 0)) * 2.4 : 0
  const travel = interval * (1 + 0.085 * depth * Math.sin(phase))
  const delays = [0]
  for (let i = 1; i < order.length; i++) {
    const distance = Math.abs(order[i] - order[i - 1])
    const spacing = 1.18 - (0.36 * i) / (order.length - 1) + 0.075 * Math.sin(phase + i)
    delays.push(delays[i - 1] + travel * distance * spacing)
  }
  const budget = Math.min(gapMs - 32, (gate ?? Infinity) * 0.55)
  const scale = order.length > 1 ? Math.min(1, budget / delays.at(-1)!) : 1
  return order.map((string, i) => {
    const delay = Math.round(delays[i] * scale)
    const progress = i / Math.max(1, order.length - 1)
    // Lean into the low-middle strings going down, release pressure toward the bass going up.
    const falloff =
      up && !light ? 0.15 + 0.46 * progress ** 1.5 : 0.22 * progress - 0.07 * Math.sin(Math.PI * progress)
    const pressure = 0.96 + 0.045 * Math.cos(phase + i * 1.7) + 0.025 * Math.sin(phase * 0.7)
    const pick = sweeping ? (1 - depth * falloff) * pressure : 1 - 0.048 * i
    return {
      string,
      delay,
      velocity: Math.min(1, attack * strength * pick),
      duration: gate === undefined ? undefined : Math.max(30, gate - delay),
    }
  })
}
