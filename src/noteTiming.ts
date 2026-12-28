import { clamp } from './project'
import type { Note } from './types'

export type TimingAction = 'move' | 'start' | 'end'

// Work from the original note on every pointer move so rounding never accumulates.
export function adjustTiming(note: Note, action: TimingAction, delta: number, bars: number, grid = 0): Note {
  const { start, duration } = note
  const end = start + duration
  const limit = bars * 4
  const min = Math.min(duration, grid || 0.01)
  const point = (action === 'end' ? end : start) + delta
  const target = grid ? Math.round(point / grid) * grid : point
  if (action === 'move') {
    return { ...note, start: clamp(target, 0, limit - duration) }
  }
  if (action === 'start') {
    const left = clamp(target, 0, end - min)
    return { ...note, start: left, duration: end - left }
  }
  return { ...note, duration: clamp(target - start, min, limit - start) }
}

// Arrow controls step from one grid line to the next, including for off-grid recordings.
export function nudgeTiming(note: Note, action: TimingAction, direction: number, bars: number, grid: number) {
  const point = action === 'end' ? note.start + note.duration : note.start
  const delta = grid
    ? (Math.floor((direction * point) / grid + 1e-8) + 1) * direction * grid - point
    : direction * 0.01
  return adjustTiming(note, action, delta, bars, grid)
}
