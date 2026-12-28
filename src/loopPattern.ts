import type { LoopPattern } from './drumLoop'
import { position, type Note } from './types'

export type LoopHit = { note: Note; layer: number }
export type LoopCursor = { bar: number; row: number; step: number }

export function loopGridKey(key: string, cursor: LoopCursor, bars: number, rows: number) {
  const { bar, row, step } = cursor
  switch (key) {
    case 'ArrowLeft':
    case 'ArrowRight': {
      const length = bars * 16
      const next = (bar * 16 + step + (key === 'ArrowRight' ? 1 : -1) + length) % length
      return { bar: Math.floor(next / 16), row, step: next % 16 }
    }
    case 'ArrowUp':
      return { ...cursor, row: Math.max(0, row - 1) }
    case 'ArrowDown':
      return { ...cursor, row: Math.min(rows - 1, row + 1) }
    case 'Home':
      return { ...cursor, step: 0 }
    case 'End':
      return { ...cursor, step: 15 }
    case 'Enter':
    case ' ':
      return 'choose'
    case 'Backspace':
    case 'Delete':
      return 'delete'
  }
}

// Use the same nearest sixteenth as the strip, including wraparound and snapped flams.
export function stepOf(note: Note, bars: number, snap: boolean) {
  return Math.round(position(note, { bars, quantize: snap ? 1 : 0 }) * 4) % (bars * 16)
}

export function stepCells(pattern: LoopPattern, bars: number, bar: number, layer: number) {
  const cells = new Map<number, LoopHit[][]>()
  pattern.layers.forEach(({ notes }, index) => {
    if (layer !== -1 && layer !== index) return
    for (const note of notes) {
      const step = stepOf(note, bars, pattern.snap) - bar * 16
      if (step < 0 || step >= 16) continue
      if (!cells.has(note.midi))
        cells.set(
          note.midi,
          Array.from({ length: 16 }, () => []),
        )
      cells.get(note.midi)![step].push({ note, layer: index })
    }
  })
  return cells
}

// Retain empty layers until Apply so deleting the last hit doesn't change the edit target.
export function changeHit(pattern: LoopPattern, { note, layer }: LoopHit, remove = false): LoopPattern {
  const layers = pattern.layers.slice()
  const notes = layers[layer].notes.slice()
  const index = notes.findIndex((n) => n.id === note.id)
  if (remove) {
    if (index < 0) return pattern
    notes.splice(index, 1)
  } else if (index < 0) notes.push(note)
  else notes[index] = note
  layers[layer] = { ...layers[layer], notes }
  return { ...pattern, layers }
}

export function shiftHit(note: Note, beats: number, bars: number) {
  const length = bars * 4
  const start = note.start + beats
  return { ...note, start: start < 0 ? start + length : start % length }
}
