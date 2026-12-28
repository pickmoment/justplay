import type { PerformProps, StrikeTiming } from './types'
import { missedSteps } from './stepTiming'

export const patterns = ['기본 화음', '아르페지오', '발라드', '왈츠'] as const
export type PianoPattern = (typeof patterns)[number]

export function pianoPattern(pattern: PianoPattern, notes: number[]): number[][] {
  const [bass, third, fifth, seventh] = notes
  if (pattern === '기본 화음') return [notes]
  if (pattern === '왈츠') return [[bass], notes.slice(1), notes.slice(1)]
  const high = bass + 12
  if (pattern === '발라드') {
    // Power chords already have the upper octave in place of the third tone.
    const phrase = [bass, fifth === high ? third : fifth, high, third + 12]
    if (seventh !== undefined) phrase.push(seventh, fifth, third, fifth)
    return phrase.map((note) => [note])
  }
  const up = seventh === undefined ? notes : [...notes, high]
  return [...up, ...up.slice(1, -1).reverse()].map((note) => [note])
}

export type PatternNote = { midi: number; velocity: number; off: () => void }

// Schedule one step ahead. Until its audio frame arrives we can still cancel the
// entire step, including the notes that Studio provisionally added to the take.
export function startPianoPattern(
  { audioTime, onPlay, bpm }: Pick<PerformProps, 'audioTime' | 'onPlay' | 'bpm'>,
  pattern: Exclude<PianoPattern, '기본 화음'>,
  notes: number[],
  velocity: number,
  once: boolean,
  sound: (index: number, notes: PatternNote[]) => void,
) {
  const steps = pianoPattern(pattern, notes)
  const group: StrikeTiming['group'] = {}
  const seconds = (tempo: number) => (pattern === '왈츠' ? 60 : 30) / tempo
  let interval = seconds(bpm)
  let count = 0
  let offset = 0
  let timer: number | undefined
  let pending: PatternNote[] | undefined
  let stopped = false

  function queue() {
    if (stopped) return
    const now = audioTime()
    let wait = (group.start ?? now) + offset - now
    // Skip missed steps after a stall instead of playing them all at once.
    if (!pending) {
      const missed = missedSteps(-wait, interval)
      count += missed
      offset += missed * interval
      wait += missed * interval
    }
    if (wait > 0.028) {
      timer = window.setTimeout(queue, (wait - 0.024) * 1000)
      return
    }
    if (once && count >= steps.length) {
      if (wait > 0) timer = window.setTimeout(queue, Math.max(4, wait * 1000))
      else {
        stopped = true
        sound(-1, [])
      }
      return
    }
    const index = count % steps.length
    const accent = index === 0 ? 0.82 : index % 2 ? 0.62 : 0.7
    const force = (velocity * accent) / Math.sqrt(steps[index].length)
    pending ??= steps[index].map((midi) => ({
      midi,
      velocity: force,
      off: onPlay(midi, force, undefined, { group, offset }),
    }))
    if (wait > 0) {
      timer = window.setTimeout(queue, Math.max(4, wait * 1000))
      return
    }
    sound(index, pending)
    pending = undefined
    if (group.start === undefined) return
    count++
    offset += interval
    timer = window.setTimeout(queue, Math.max(4, (group.start + offset - audioTime() - 0.024) * 1000))
  }
  function stop() {
    stopped = true
    window.clearTimeout(timer)
    pending?.forEach((n) => n.off())
    pending = undefined
  }
  function setTempo(tempo: number) {
    const next = seconds(tempo)
    if (stopped || group.start === undefined || interval === next) return
    // Preserve how far through the beat the player was when they changed BPM.
    const elapsed = audioTime() - group.start
    if (!pending) {
      window.clearTimeout(timer)
      offset = elapsed + (offset - elapsed) * (next / interval)
    }
    interval = next
    if (!pending) queue()
  }
  queue()
  return { stop, setTempo }
}
