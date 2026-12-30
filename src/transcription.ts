import { scoreMeter, textLimit, textPreview, type TextScore } from './lessonText'
import { pitch } from './performance'

// Snapshot on key-down only. Releasing the fingers one at a time preserves the chord.
export function captureKeys(show: (notes: number[]) => void) {
  const held = new Set<{ midi: number }>()
  return (midi: number) => {
    const key = { midi }
    held.add(key)
    show([...new Set(Array.from(held, (k) => k.midi))].sort((a, b) => a - b))
    return () => {
      held.delete(key)
    }
  }
}

export function noteSymbol(notes: number[]) {
  const names = notes.map((n) => pitch(n).replace('♯', '#'))
  return names.length > 1 ? '[' + names.join(' ') + ']' : names.join('')
}

export type Selection = { from: number; to: number }
export type Draft = { name: string; source: TextScore }
export const draftKey = 'justplay.transcription'
export const lengths = [2, 4, 8, 16, 32]

export function readDraft(): Draft {
  try {
    const saved = localStorage.getItem(draftKey)
    if (saved) {
      const { source, name }: Draft = JSON.parse(saved)
      scoreMeter(source)
      if (
        typeof name === 'string' &&
        typeof source.text === 'string' &&
        Number.isFinite(source.bpm) &&
        lengths.includes(source.division)
      )
        return { name, source }
    }
  } catch {
    // A missing draft or unavailable storage should never block playing.
  }
  return { name: '', source: { text: '', bpm: 90, beats: 4, division: 4 } }
}

export function insertStep(score: TextScore, { from, to }: Selection, symbol: string, length: number) {
  const left = score.text.slice(0, from)
  const right = score.text.slice(to)
  if (symbol === '-' && (!left.trim() || /(?:^|[\s|,])(?:R|쉼|\.)(?::\d+\.?)?\s*$/i.test(left)))
    throw Error('늘릴 음을 먼저 기록하세요.')
  // In a score with bar lines, an unqualified single note can fill the entire bar.
  const explicit = length !== score.division || score.text.includes('|')
  const token = explicit ? symbol + ':' + length : symbol
  const before = left + (left && !/[\s,(]$/.test(left) ? ' ' : '') + token
  const text = before + (right && !/^[\s,)]/.test(right) ? ' ' : '') + right
  if (text.length > textLimit) throw Error('한 곡에 6,000자까지 입력할 수 있어요.')
  return { text, from: before.length, to: before.length }
}

// Slice the parsed timeline so ties, measure padding and text offsets survive a partial preview.
export function previewSteps(score: TextScore, range: 'all' | 'recent' | Selection) {
  const song = textPreview(score)
  if (range === 'all') return song
  const end = song.cues.at(-1)!.end
  let start = Math.max(0, end - (120 * scoreMeter(score).quarters) / score.bpm)
  let stop = end
  if (range !== 'recent') {
    // A selection inside a repeat should stop before the first unselected note.
    const first = song.cues.findIndex((c) => c.from < range.to && c.to > range.from)
    if (first < 0) throw Error('들을 음을 선택하세요.')
    start = song.cues[first].start
    stop = song.cues[first].end
    for (let i = first + 1; i < song.cues.length; i++) {
      const cue = song.cues[i]
      if (cue.from >= range.to || cue.to <= range.from) break
      stop = cue.end
    }
  }
  const notes = song.notes
    .filter((n) => n.start < stop && n.start + n.duration > start + 1e-8)
    .map((n) => ({
      ...n,
      start: Math.max(0, n.start - start),
      duration: Math.min(stop, n.start + n.duration) - Math.max(start, n.start),
    }))
  if (!notes.length) throw Error('이 구간에는 들을 음이 없어요.')
  return {
    ...song,
    notes,
    cues: song.cues
      .filter((c) => c.end > start + 1e-8 && c.start < stop)
      .map((c) => ({ ...c, start: Math.max(0, c.start - start), end: c.end - start })),
  }
}
