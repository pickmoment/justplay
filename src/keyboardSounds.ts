import { loopEndFrames } from './keyboardLoops'

// Bank IDs are stored in hand settings and recorded notes. The original
// daegeum already occupies 75, so pan flute gets a separate local ID.
export const daegeum = 75
export const panFlute = 128
// Release is the exponential gain time constant in seconds, measured from key-up.
const standardSounds = [
  { program: 0, name: '그랜드 피아노', release: 0.065 },
  { program: 5, name: '일렉트릭 피아노', release: 0.085 },
  { program: 4, name: '로즈 피아노', release: 0.085 },
  { program: 16, name: '오르간', release: 0.019 },
  { program: 21, name: '아코디언', release: 0.038 },
  { program: 48, name: '스트링', release: 0.125 },
  { program: 40, name: '바이올린', release: 0.056 },
  { program: 42, name: '첼로', release: 0.081 },
  { program: 107, name: '가야금', release: 0.14 },
  { program: daegeum, name: '대금', release: 0.074 },
  { program: 73, name: '플루트', release: 0.043 },
  { program: 68, name: '오보에', release: 0.046 },
  { program: 65, name: '색소폰', release: 0.039 },
  { program: 10, name: '오르골', release: 0.17 },
  { program: 108, name: '칼림바', release: 0.115 },
  { program: 89, name: '신스 패드', release: 0.21 },
]
const meditationSounds = [
  { program: 14, name: '싱잉볼', release: 0.64 },
  { program: 114, name: '핸드팬', release: 0.37 },
  { program: 98, name: '크리스털 벨', release: 0.52 },
  { program: 79, name: '오카리나', release: 0.21 },
  { program: panFlute, name: '팬플루트', release: 0.23 },
  { program: 46, name: '하프', release: 0.39 },
  { program: 88, name: '명상 패드', release: 0.56 },
]
export const keyboardSoundGroups = [
  { label: '일반', sounds: standardSounds },
  { label: '명상', sounds: meditationSounds },
]
export const keyboardSounds = keyboardSoundGroups.flatMap((group) => group.sounds)
export type KeyboardSounds = { main: number; left?: number }
// Older recordings and saved hand settings use 77 for the retired bamboo flute.
const findSound = (program: number) => keyboardSounds.find((s) => s.program === (program === 77 ? 79 : program))
export const keyboardSound = (program: number) => findSound(program) ?? keyboardSounds[0]
export const soundStyle = (program: number) => (program ? 'keys:' + program : undefined)
export const soundProgram = (style?: string) =>
  style?.startsWith('keys:') ? keyboardSound(Number(style.slice(5))).program : 0

const preference = 'justplay.keyboard.sounds'
export function loadKeyboardSounds(): KeyboardSounds {
  try {
    const saved = JSON.parse(localStorage.getItem(preference) ?? 'null')
    if (saved) {
      const main = keyboardSound(saved.main).program
      const left = findSound(saved.left)
      return left ? { main, left: left.program } : { main }
    }
  } catch {
    // The original piano needs no stored preference.
  }
  return { main: 0 }
}
export function saveKeyboardSounds(value: KeyboardSounds) {
  try {
    localStorage.setItem(preference, JSON.stringify(value))
  } catch {
    // The current session can still use the selected sounds.
  }
}

// Each bank contains three-second slots, sampled at C, E and G from C2.
// Saxophone stops at C6. Use the nearest recorded pitch outside the bank.
export const keyboardSampleRate = 32000
const roots = [36, 40, 43, 48, 52, 55, 60, 64, 67, 72, 76, 79, 84, 88, 91, 96]
export function keyboardSample(program: number, midi: number) {
  let index = 0
  const count = program === 65 ? 13 : roots.length
  while (index + 1 < count && midi > (roots[index] + roots[index + 1]) / 2) index++
  const end = loopEndFrames[program]?.[index] ?? (program === 88 ? 81600 : 0)
  return {
    root: roots[index],
    index,
    sustain: end > 0,
    loopEnd: end / keyboardSampleRate,
  }
}
