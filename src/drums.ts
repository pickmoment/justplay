export const drumNames: Record<number, string> = {
  36: '킥',
  37: '림클릭',
  38: '스네어',
  40: '림샷',
  42: '하이햇',
  44: '페달 햇',
  47: '미드 톰',
  51: '라이드',
  53: '라이드 벨',
  46: '오픈 햇',
  45: '로우 톰',
  50: '하이 톰',
  39: '클랩',
  49: '크래시',
}

// Imported GM aliases share their sample's channel, as do rolls, ghost notes and flams.
const aliases: Record<number, number> = { 35: 36, 41: 45, 43: 45, 48: 47, 52: 49, 55: 49, 57: 49, 59: 51 }
export const drumKey = (midi: number) => aliases[midi] ?? midi
export type DrumVolumes = Partial<Record<number, number>>
export const drumGain = (levels: DrumVolumes, midi: number) => (levels[drumKey(midi)] ?? 100) / 100
const mixKey = 'justplay.drums.volumes'
export function loadDrumVolumes(): DrumVolumes {
  const levels: DrumVolumes = {}
  try {
    const saved = JSON.parse(localStorage.getItem(mixKey) ?? '{}')
    for (const midi of Object.keys(drumNames).map(Number)) {
      const value = saved?.[midi]
      if (Number.isInteger(value) && value >= 0 && value <= 150) levels[midi] = value
    }
  } catch {
    // The default mix works without browser storage.
  }
  return levels
}
export function saveDrumVolumes(levels: DrumVolumes) {
  try {
    localStorage.setItem(mixKey, JSON.stringify(levels))
  } catch {
    // Keep the live mix for this session.
  }
}

export type DrumPad = {
  key: string
  midi: number
  technique?: 'ghost' | 'hats' | 'roll' | 'flam'
}

export const twoHands: DrumPad[] = [
  { key: 'W', midi: 50 },
  { key: 'E', midi: 47 },
  { key: 'R', midi: 45 },
  { key: 'U', midi: 49 },
  { key: 'I', midi: 51 },
  { key: 'O', midi: 53 },
  { key: 'S', midi: 37 },
  { key: 'D', midi: 36 },
  { key: 'F', midi: 38 },
  { key: 'J', midi: 42 },
  { key: 'K', midi: 46 },
  { key: 'L', midi: 44 },
  { key: 'X', midi: 40 },
  { key: 'C', midi: 38, technique: 'ghost' },
  { key: 'V', midi: 42, technique: 'hats' },
  { key: 'N', midi: 38, technique: 'roll' },
  { key: 'M', midi: 38, technique: 'flam' },
  { key: ',', midi: 39 },
]
export const oneHand: DrumPad[] = [50, 45, 39, 49, 36, 38, 42, 46].map((midi, i) => ({
  midi,
  key: 'QWERASDF'[i],
}))

export const techniques = {
  ghost: { label: '고스트', tip: '약한 스네어' },
  hats: { label: '하이햇', tip: '길게 8분음표' },
  roll: { label: '스네어 롤', tip: '길게 16분음표' },
  flam: { label: '플램', tip: '약하게 한 타 먼저' },
}

export function drumIndex(pads: DrumPad[], key: string) {
  if (key === 'Comma') key = ','
  return pads.findIndex((pad) => (key === 'Space' ? pad.midi === 36 : pad.key === key))
}

// All offsets are relative to the first hit, independent of timer jitter.
export function drumStrike(pad: DrumPad, index: number, bpm: number, force: number) {
  const { technique } = pad
  const interval = technique === 'hats' ? 30 / bpm : technique === 'roll' ? 15 / bpm : 0
  const accents = technique === 'hats' ? [1, 0.57, 0.86, 0.63] : [1, 0.72, 0.87, 0.67]
  const strength = technique === 'ghost' ? 0.33 : interval ? accents[index % 4] : 1
  return {
    velocity: force * strength,
    interval,
    offset: index * interval,
    grace: technique === 'flam' ? { velocity: force * 0.4, gap: 0.032 - 0.008 * force } : undefined,
  }
}

const preference = 'justplay.drums'
export function drumPreferences() {
  try {
    const saved = JSON.parse(localStorage.getItem(preference) ?? 'null')
    if (
      typeof saved?.single === 'boolean' &&
      Number.isInteger(saved.bpm) &&
      saved.bpm >= 40 &&
      saved.bpm <= 240
    )
      return { single: saved.single as boolean, bpm: saved.bpm as number, autoStart: saved.autoStart === true }
  } catch {
    // Storage may be unavailable.
  }
  return { single: false, bpm: 96, autoStart: false }
}
export function saveDrumPreferences(settings: ReturnType<typeof drumPreferences>) {
  try {
    localStorage.setItem(preference, JSON.stringify(settings))
  } catch {
    // Keep session settings.
  }
}
