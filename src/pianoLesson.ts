import type { PerformanceNote } from './midi'
import type { Project } from './types'

export type TextCue = { from: number; to: number; start: number; end: number }
export type Lesson = {
  name: string
  notes: PerformanceNote[]
  parts: string[]
  selected: string
  combined: boolean
  cues?: TextCue[]
}
export function lesson(name: string, notes: PerformanceNote[]): Lesson {
  const playable = notes.filter((n) => n.track !== 'drums' && n.velocity > 0)
  if (!playable.length) throw new Error('연습할 멜로디가 없어요. 음이 있는 MIDI 파일을 선택하세요.')
  const parts = [...new Set(playable.map((n) => n.part))]
  const piano = new Set(playable.filter((n) => n.track === 'piano').map((n) => n.part))
  return {
    name,
    notes,
    parts,
    combined: piano.size > 1,
    selected: piano.size > 1 ? '' : ([...piano][0] ?? parts[0]),
  }
}

export function exampleLesson(project: Project) {
  const seconds = 60 / project.bpm
  // Skip the count-in, but keep any melody pickup before the first downbeat.
  const music = project.notes.filter((n) => n.track !== 'drums')
  const first = music.reduce((start, n) => Math.min(start, n.start), Infinity)
  const notes = music
    .map((n) => ({
      ...n,
      part: n.track === 'piano' ? '피아노' : '기타',
      start: (n.start - first) * seconds,
      duration: n.duration * seconds,
    }))
    .sort((a, b) => a.start - b.start)
  return { ...lesson(project.name, notes), parts: ['피아노'] }
}

export function included(note: PerformanceNote, selected: string) {
  return (
    note.velocity > 0 && note.track !== 'drums' && (selected ? note.part === selected : note.track === 'piano')
  )
}

export function cueGroups(song: Lesson) {
  const groups: number[][] = []
  let previous = -1
  for (const note of song.notes) {
    if (!included(note, song.selected)) continue
    if (previous !== note.start) groups.push([])
    previous = note.start
    const group = groups.at(-1)!
    if (!group.includes(note.midi)) group.push(note.midi)
  }
  return groups.map((group) => group.sort((a, b) => a - b))
}

export const beginning = { index: 0, played: [] as number[], mistake: null as number | null }
export function remainingNotes(groups: number[][], { index, played }: typeof beginning) {
  return groups[index]?.filter((n) => !played.includes(n)) ?? []
}

export function lessonHints(groups: number[][], progress: typeof beginning, memory = false) {
  return {
    targets: memory && progress.mistake === null ? [] : remainingNotes(groups, progress),
    upcoming: memory ? [] : (groups[progress.index + 1] ?? []),
  }
}

export function strike(groups: number[][], progress: typeof beginning, midi: number) {
  const group = groups[progress.index]
  if (!group || progress.played.includes(midi)) return progress
  if (!group.includes(midi)) return { ...progress, mistake: midi }
  const played = [...progress.played, midi]
  return played.length === group.length
    ? { ...beginning, index: progress.index + 1 }
    : { ...progress, played, mistake: null }
}

// Work from the actual pads in screen order, including the player's preferred octave.
export function lessonPitches(pitches: number[], targets: number[]) {
  if (targets.every((n) => pitches.includes(n))) return pitches
  const first = targets[0]
  const shifts = new Set(pitches.map((n) => 12 * Math.round((first - n) / 12)))
  let best = 0
  let distance = Infinity
  let count = 0
  for (const shift of shifts) {
    const gap = Math.min(...pitches.map((n) => Math.abs(n + shift - first)))
    const shown = targets.filter((n) => pitches.includes(n - shift)).length
    if (
      gap < distance ||
      (gap === distance && (shown > count || (shown === count && Math.abs(shift) < Math.abs(best))))
    ) {
      best = shift
      distance = gap
      count = shown
    }
  }
  const result = pitches.map((n) => n + best)
  // A limited scale may lack this pitch class at every octave. Borrow just one pad for this cue.
  if (distance > 0) {
    const index = result.findIndex((n) => Math.abs(n - first) === distance)
    result[index] = first
  }
  return result
}

export function lessonDuration(song: Lesson) {
  return song.cues?.at(-1)?.end ?? song.notes.reduce((max, n) => Math.max(max, n.start + n.duration), 0)
}

// Audio is scheduled slightly ahead, while highlights follow the actual playhead.
export function playback(song: Lesson, play: (note: PerformanceNote) => void) {
  let next = 0
  let active: PerformanceNote[] = []
  const end = lessonDuration(song)
  return (time: number) => {
    if (time >= end) return null
    while (next < song.notes.length && song.notes[next].start <= time + 0.09) {
      const note = song.notes[next++]
      if (note.start + note.duration <= time || !note.velocity) continue
      play(note)
      if (included(note, song.selected)) active.push(note)
    }
    active = active.filter((n) => time < n.start + n.duration)
    return active.filter((n) => n.start <= time).map((n) => n.midi)
  }
}
