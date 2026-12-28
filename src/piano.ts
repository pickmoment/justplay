export const scales = [
  { name: 'C 메이저', root: 60, steps: [0, 2, 4, 5, 7, 9, 11] },
  { name: 'C 펜타토닉', root: 60, steps: [0, 2, 4, 7, 9] },
  { name: 'A 마이너', root: 57, steps: [0, 2, 3, 5, 7, 8, 10] },
  { name: 'A 블루스', root: 57, steps: [0, 3, 5, 6, 7, 10] },
]

export const naturalRows = ['QWERUIOP', 'ASDFJKL;', 'ZXCVNM,.']
export type PianoChord = { key: string; name: string; notes: number[] }
export const accompaniment: PianoChord[] = [
  { key: 'Q', name: 'Dm', notes: [50, 53, 57] },
  { key: 'W', name: 'Em', notes: [52, 55, 59] },
  { key: 'E', name: 'D', notes: [50, 54, 57] },
  { key: 'R', name: 'E', notes: [52, 56, 59] },
  { key: 'A', name: 'C', notes: [48, 52, 55] },
  { key: 'S', name: 'G', notes: [43, 47, 50] },
  { key: 'D', name: 'Am', notes: [45, 48, 52] },
  { key: 'F', name: 'F', notes: [41, 45, 48] },
  { key: 'Z', name: 'Cmaj7', notes: [48, 52, 55, 59] },
  { key: 'X', name: 'G7', notes: [43, 47, 50, 53] },
  { key: 'C', name: 'Am7', notes: [45, 48, 52, 55] },
  { key: 'V', name: 'Fmaj7', notes: [41, 45, 48, 52] },
]
export const chordRow = [...'ZXCVNM,.'].map((key, i) => ({ ...accompaniment[(i + 4) % 8], key }))

// Four consecutive degrees per row, with the tonic under the right index finger.
export function melodyKeys(scaleIndex: number, octave: number, shift: Accidental = 0) {
  const { root, steps } = scales[scaleIndex]
  return naturalRows.map((keys, row) =>
    [...keys.slice(4)].map((key, column) => {
      const degree = 4 * (1 - row) + column
      const register = Math.floor(degree / steps.length)
      return { key, midi: root + 12 * (octave + register) + steps[degree - register * steps.length] + shift }
    }),
  )
}
export const octaveShortcuts = { grid: ['T', 'Y', 'B'], keyboard: [',', '.', '/'] }
export function pianoKey(code: string) {
  return code === 'Comma' ? ',' : code === 'Period' ? '.' : code === 'Slash' ? '/' : code
}
export type Accidental = -1 | 0 | 1
export type Modifier = 'G' | 'H' | '1'
export type HandShifts = [Accidental, Accidental]
export function handShifts(held: Record<string, Modifier>, latched: Accidental): HandShifts {
  const keys = Object.values(held)
  if (keys.includes('1')) return [1, 1]
  return [keys.includes('G') ? 1 : latched, keys.includes('H') ? 1 : latched]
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
