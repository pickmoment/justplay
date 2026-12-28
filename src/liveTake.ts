import { emptyProject, labels, uid } from './project'
import type { Note, Project, Track } from './types'
import type { Lesson } from './pianoLesson'

export const maxTakeBars = 64

export function reviewPlayback(project: Project, bar: number): Lesson {
  const from = bar * 4
  const sec = 60 / project.bpm
  const notes = project.notes
    .filter((n) => n.start + n.duration > from)
    .map((n) => ({
      ...n,
      part: n.track,
      start: Math.max(0, n.start - from) * sec,
      duration: (n.duration - Math.max(0, from - n.start)) * sec,
    }))
    .sort((a, b) => a.start - b.start)
  return { name: project.name, notes, parts: [], selected: '', combined: false }
}

// The audio clock, not the visual countdown or the first keypress, determines beat zero.
export class LiveTake {
  readonly start: number
  readonly seconds: number
  private notes = new Map<string, Note>()

  constructor(
    readonly bpm: number,
    countFrom: number,
    click: (at: number, accent: boolean) => void,
  ) {
    this.seconds = 60 / bpm
    this.start = countFrom + 4 * this.seconds
    for (let i = 0; i < 4; i++) click(countFrom + i * this.seconds, i === 0)
  }

  beat(time: number) {
    return (time - this.start) / this.seconds
  }

  capture(track: Track, midi: number, velocity: number, when: number, style?: string) {
    const start = this.beat(when)
    if (start < 0 || start >= maxTakeBars * 4) return
    const note: Note = { id: uid(), track, midi, velocity, start, duration: 0.15, style }
    this.notes.set(note.id, note)
    return (end: number) => {
      if (end < when) this.notes.delete(note.id)
      else if (track !== 'drums') note.duration = Math.max(0.01, (end - when) / this.seconds)
    }
  }

  project(time: number) {
    const notes = [...this.notes.values()].sort((a, b) => a.start - b.start || a.midi - b.midi)
    if (!notes.length) return
    const title = new Set(notes.map((n) => n.track)).size === 1 ? labels[notes[0].track] : '자유 연주'
    const p = emptyProject(
      title +
        ' · ' +
        new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
    )
    p.bpm = this.bpm
    p.bars = Math.min(
      maxTakeBars,
      Math.max(Math.ceil(this.beat(time) / 4), Math.floor(notes.at(-1)!.start / 4) + 1),
    )
    p.notes = notes.map((n) => ({ ...n, duration: Math.min(n.duration, p.bars * 4 - n.start) }))
    return p
  }
}
