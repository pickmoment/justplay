import type { DrumLoop } from './drumLoop'
import type { ReactNode } from 'react'
import type { Studio } from './studio'
export const tracks = ['piano', 'guitar', 'bass', 'drums'] as const
export type Track = (typeof tracks)[number]
export type Note = {
  id: string
  track: Track
  midi: number
  start: number
  duration: number
  velocity: number
  style?: string
}
export type Mixer = Record<Track, { volume: number; muted: boolean; solo: boolean }>
export type Project = {
  id: string
  name: string
  bpm: number
  bars: number
  notes: Note[]
  mixer: Mixer
  quantize: number
  updated: number
}
export type StrikeTiming = { group: { start?: number }; offset: number; accompaniment?: boolean }
// Sustain can defer the sound's release beyond the physical key lift.
export type Release = (() => void) & { lift?: () => void }
export type PerformProps = {
  endTranscription?: () => void
  screenControls?: ReactNode
  pianoStudio?: Studio
  drumLoop?: DrumLoop
  drumMix?: Studio['drumMix']
  backingBpm?: number
  backingBeat?: () => number | undefined
  free: boolean
  bpm: number
  audioTime: () => number
  track: Track
  onPlay: (midi: number, velocity: number, style?: string, timing?: StrikeTiming) => Release
  activeNotes: number[]
  disabled: boolean
}
export const audible = (mixer: Mixer, t: Track) =>
  !mixer[t].muted && (!tracks.some((k) => mixer[k].solo) || mixer[t].solo)
export function position(n: Note, p: Pick<Project, 'bars' | 'quantize'>) {
  // Quantize both strokes of a flam from the grace note's original beat.
  const gap = n.track === 'drums' && n.style?.startsWith('flam:') ? Number(n.style.slice(5)) : 0
  const anchor = n.start - (gap > 0 && gap < 0.15 ? gap : 0)
  const beat = (n.start + (Math.round(anchor * 4) / 4 - anchor) * p.quantize) % (p.bars * 4)
  return beat < 0 ? beat + p.bars * 4 : beat
}
