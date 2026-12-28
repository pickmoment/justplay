import { position, type Note, type Track } from './types'

type Entry = { start: number; note: Note }

export function lowerBound(entries: readonly { start: number }[], beat: number, origin = 0) {
  let lo = 0
  let hi = entries.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (origin + entries[mid].start < beat) lo = mid + 1
    else hi = mid
  }
  return lo
}

// One sorted pass serves both Web Audio lookahead and playhead highlights.
export class NoteSchedule {
  private readonly entries: Entry[]
  private readonly length: number
  private readonly longest = { piano: 0, guitar: 0, bass: 0, drums: 0 }

  constructor(
    notes: Note[],
    private readonly bars: number,
    private readonly quantize: number,
  ) {
    this.length = bars * 4
    this.entries = notes.map((note) => this.entry(note)).sort((a, b) => a.start - b.start)
  }

  private entry(note: Note) {
    this.longest[note.track] = Math.max(this.longest[note.track], note.duration)
    return { start: position(note, { bars: this.bars, quantize: this.quantize }), note }
  }

  // Live recording only appends notes, then changes their duration or cancels them.
  append(note: Note) {
    const entry = this.entry(note)
    let i = lowerBound(this.entries, entry.start)
    while (this.entries[i]?.start === entry.start) i++
    this.entries.splice(i, 0, entry)
  }

  finish(note: Note, replacement?: Note) {
    const start = position(note, { bars: this.bars, quantize: this.quantize })
    for (let i = lowerBound(this.entries, start); this.entries[i]?.start === start; i++) {
      if (this.entries[i].note.id !== note.id) continue
      if (replacement) this.entries[i] = this.entry(replacement)
      else this.entries.splice(i, 1)
      break
    }
  }

  // Compare in absolute beats even at the binary search boundary. Subtracting
  // the pass origin can round a fractional onset into two adjacent windows.
  between(from: number, to: number, visit: (note: Note, beat: number) => void, includeEnd = false) {
    let origin = Math.max(0, Math.floor(from / this.length)) * this.length
    let i = lowerBound(this.entries, from, origin)
    for (; origin <= to; origin += this.length, i = 0) {
      for (; i < this.entries.length; i++) {
        const { start, note } = this.entries[i]
        const beat = origin + start
        if (beat > to || (!includeEnd && beat === to)) return
        visit(note, beat)
      }
    }
  }

  active(track: Track, now: number, firstReplay: ReadonlyMap<string, number>, drumDuration = 0.19) {
    const span = track === 'drums' ? drumDuration : this.longest[track]
    const keys: number[] = []
    this.between(
      now - Math.min(span, this.length),
      now,
      (note, beat) => {
        if (note.track !== track || beat < (firstReplay.get(note.id) ?? 0)) return
        const duration = track === 'drums' ? drumDuration : Math.min(note.duration, this.length)
        if (now < beat + duration) keys.push(note.midi)
      },
      true,
    )
    return keys
  }
}
