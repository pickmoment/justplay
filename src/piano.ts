import { chordName, restoreChords, type Chord } from './chords'

export const scales = [
  { name: 'C 메이저', root: 60, steps: [0, 2, 4, 5, 7, 9, 11] },
  { name: 'C 펜타토닉', root: 60, steps: [0, 2, 4, 7, 9] },
  { name: 'A 마이너', root: 57, steps: [0, 2, 3, 5, 7, 8, 10] },
  { name: 'A 블루스', root: 57, steps: [0, 3, 5, 6, 7, 10] },
]

export const naturalRows = ['QWERUIOP', 'ASDFJKL;', 'ZXCVM,./']
export const defaultPianoChords: Chord[] = [
  { root: 0, quality: '' },
  { root: 7, quality: '' },
  { root: 9, quality: 'm' },
  { root: 5, quality: '' },
  { root: 2, quality: 'm' },
  { root: 4, quality: 'm' },
  { root: 2, quality: '' },
  { root: 4, quality: '' },
  { root: 0, quality: 'maj7' },
  { root: 7, quality: '7' },
  { root: 9, quality: 'm7' },
  { root: 5, quality: 'maj7' },
]
const intervals: Record<Chord['quality'], number[]> = {
  '': [0, 4, 7],
  m: [0, 3, 7],
  '7': [0, 4, 7, 10],
  maj7: [0, 4, 7, 11],
  m7: [0, 3, 7, 10],
  sus2: [0, 2, 7],
  sus4: [0, 5, 7],
  '5': [0, 7, 12],
}
export const progressions = [
  [0, 1, 2, 3],
  [2, 3, 0, 1],
  [3, 1, 5, 2],
  [8, 9, 10, 11],
].map((slots) => slots.map((i) => defaultPianoChords[i]))

// Both layouts share the same slots, with the four progression chords under the left hand.
export function pianoPads(oneRow: boolean, chords = defaultPianoChords) {
  const keys = oneRow ? naturalRows[2] : 'QWERASDFZXCV'
  return [...keys].map((key, i) => {
    const slot = oneRow || i >= 8 ? i : (i + 4) % 8
    const chord = chords[slot]
    const bass = (chord.root < 5 ? 48 : 36) + chord.root
    const notes = intervals[chord.quality].map((n) => bass + n)
    return { key, slot, chord, name: chordName(chord), notes }
  })
}
export type PianoChord = ReturnType<typeof pianoPads>[number]
export function nextChordIndex(bank: PianoChord[], selected: number) {
  const slot = bank[selected]?.slot ?? -1
  const next = slot < 4 ? (slot + 1) % 4 : 0
  return bank.findIndex((pad) => pad.slot === next)
}
const chordPref = 'justplay.piano.chords'
export function loadPianoChords() {
  try {
    return restoreChords(JSON.parse(localStorage.getItem(chordPref) ?? 'null'), defaultPianoChords)
  } catch {
    return defaultPianoChords
  }
}
export function savePianoChords(chords: Chord[]) {
  try {
    localStorage.setItem(chordPref, JSON.stringify(chords))
  } catch {
    /* Keep the changes for this session. */
  }
}

// Count scale degrees from the bottom left of each four-column hand.
function handKeys(scaleIndex: number, octave: number, shift: Accidental, start: 0 | 4, firstDegree: number) {
  const { root, steps } = scales[scaleIndex]
  return naturalRows.map((keys, row) =>
    [...keys.slice(start, start + 4)].map((key, column) => {
      const degree = firstDegree + 4 * (2 - row) + column
      const register = Math.floor(degree / steps.length)
      return { key, midi: root + 12 * (octave + register) + steps[degree - register * steps.length] + shift }
    }),
  )
}
export function melodyKeys(scaleIndex: number, octave: number, shift: Accidental = 0) {
  return handKeys(scaleIndex, octave, shift, 4, -4)
}
export function splitScaleKeys(scaleIndex: number, octave: number, shifts: HandShifts = [0, 0]) {
  // R ends and M begins on the same tonic, regardless of the scale length.
  const left = handKeys(scaleIndex, octave, shifts[0], 0, -11)
  const right = handKeys(scaleIndex, octave, shifts[1], 4, 0)
  return left.map((row, i) => [...row, ...right[i]])
}
export const octaveShortcuts = { grid: ['T', 'Y', 'B'], keyboard: [',', '.', '/'] }
export function pianoKey(code: string) {
  return code === 'Comma' ? ',' : code === 'Period' ? '.' : code === 'Slash' ? '/' : code
}
export type Accidental = -1 | 0 | 1
export type Modifier = 'G' | 'H' | '1'
export type HandShifts = [Accidental, Accidental]
export function handShifts(held: Record<string, Modifier>, latched: Accidental, duo = false): HandShifts {
  const keys = Object.values(held)
  if (keys.includes('1')) return [1, 1]
  if (duo) return [0, keys.includes('H') ? 1 : latched]
  // Each hand holds the modifier for the opposite hand.
  return [keys.includes('H') ? 1 : latched, keys.includes('G') ? 1 : latched]
}

export const blackDigits = '34890'
// The number row always plays the five black keys of the selected C-to-C octave.
export function blackKeys(octave: number) {
  return [1, 3, 6, 8, 10].map((interval, i) => ({
    key: blackDigits[i],
    midi: 60 + octave * 12 + interval,
  }))
}
const [cSharp, dSharp, fSharp, gSharp, aSharp] = blackDigits
export const chromaticKeys = `ZSXDCVGBHNJMQ${cSharp}W${dSharp}ER${fSharp}T${gSharp}Y${aSharp}UI`
export const easyKeys = "ASDFGHJKL;'"
export const octaves = [-3, -2, -1, 0, 1, 2]
export const clampOctave = (n: number) => Math.max(-3, Math.min(2, n))
export const signed = (n: number) => (n > 0 ? '+' + n : String(n))
export const holdKeys: Record<string, string> = {
  AltLeft: '왼쪽 Alt',
  AltRight: '오른쪽 Alt',
  ArrowDown: '↓',
  ArrowUp: '↑',
  ArrowLeft: '←',
  ArrowRight: '→',
  Backquote: '`',
  Minus: '-',
  Equal: '=',
  Backslash: '＼',
  '5': '5',
  '6': '6',
  '7': '7',
  off: '사용 안 함',
}
export type Bindings = [string, string]
export const defaults: Bindings = ['AltLeft', 'AltRight']
const pref = 'justplay.octaveKeys'
// Keep existing numeric octave shortcuts in order without masking a black key.
const previousDigits = new Map([
  ['8', '5'],
  ['9', '6'],
  ['0', '7'],
])
export function resolveBindings(read: unknown): Bindings {
  if (!Array.isArray(read) || read.length !== 2) return defaults
  const [down, up] = read.map((key) => previousDigits.get(key) ?? key)
  if (![down, up].every((key) => typeof key === 'string' && Object.hasOwn(holdKeys, key))) return defaults
  if (down === up && down !== 'off') return defaults
  return [down, up]
}
export function loadBindings(): Bindings {
  try {
    return resolveBindings(JSON.parse(localStorage.getItem(pref) ?? 'null'))
  } catch {
    return defaults
  }
}
export function saveBindings(keys: Bindings) {
  try {
    localStorage.setItem(pref, JSON.stringify(keys))
  } catch {
    /* Keep session preferences. */
  }
}
export function scaleKeys(scaleIndex: number, octave: number, shifts: HandShifts = [0, 0]) {
  const { root, steps } = scales[scaleIndex]
  return naturalRows.map((keys, row) => {
    const start = root + 12 * (octave + 1 - row)
    return [...steps, 12].map((interval, i) => ({
      key: keys[i],
      midi: start + interval + shifts[i < 4 ? 0 : 1],
    }))
  })
}
