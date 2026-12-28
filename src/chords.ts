export const roots = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B']
export const qualities = ['', 'm', '7', 'maj7', 'm7', 'sus2', 'sus4', '5'] as const
export type Chord = { root: number; quality: (typeof qualities)[number] }
export const chordName = (c: Chord, capo = 0) => roots[(c.root + capo) % 12] + c.quality

export function restoreChords(value: unknown, defaults: Chord[]): Chord[] {
  if (!Array.isArray(value)) return defaults
  return defaults.map((fallback, slot) => {
    const c = value[slot]
    return Number.isInteger(c?.root) && c.root >= 0 && c.root < roots.length && qualities.includes(c.quality)
      ? { root: c.root, quality: c.quality }
      : fallback
  })
}
