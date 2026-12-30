import { scoreMeter, textLimit, textPreview, type TextScore } from './lessonText'
import { pitch } from './performance'

export type KeyStroke = { midi: number; start: number; end?: number }
export type LengthMode = 'auto' | 'dotted' | number

// A new attack picks the chord. Lifts only update its durations, even with sustain on.
export function captureKeys(show: (keys: KeyStroke[]) => void, now = () => performance.now()) {
  const held = new Set<KeyStroke>()
  let chord: KeyStroke[] = []
  function publish() {
    // Two physical keys can share a pitch. Keep it until both have been lifted.
    const voices = new Map<number, KeyStroke>()
    for (const key of chord) {
      const voice = voices.get(key.midi)
      if (!voice) voices.set(key.midi, { ...key })
      else if (voice.end === undefined || key.end === undefined) voice.end = undefined
      else voice.end = Math.max(voice.end, key.end)
    }
    show([...voices.values()].sort((a, b) => a.midi - b.midi))
  }
  return (midi: number) => {
    const key: KeyStroke = { midi, start: now() }
    held.add(key)
    chord = [...held]
    publish()
    return () => {
      if (!held.delete(key)) return
      key.end = now()
      publish()
    }
  }
}

export type Selection = { from: number; to: number }
export type Draft = { name: string; source: TextScore }
export const draftKey = 'justplay.transcription'
const lengths = [2, 4, 8, 16, 32]
export const fixedLengths = [1, ...lengths]
const durations = fixedLengths.flatMap((n) => [
  { beats: 4 / n, suffix: String(n), label: n === 1 ? '온음표' : n + '분음표', dotted: false },
  { beats: 6 / n, suffix: n + '.', label: n === 1 ? '점온음표' : '점' + n + '분음표', dotted: true },
])

export function detectLength(ms: number, bpm: number, dotted: boolean) {
  const beats = (ms * bpm) / 60000
  let closest = durations[0]
  for (const length of durations) {
    if (length.dotted && !dotted) continue
    if (Math.abs(length.beats - beats) < Math.abs(closest.beats - beats)) closest = length
  }
  return closest
}

export function measuredStep(keys: KeyStroke[], mode: LengthMode, bpm: number, now: number) {
  const names = keys.map((key) => pitch(key.midi).replace('♯', '#'))
  const symbol = names.length > 1 ? '[' + names.join(' ') + ']' : names.join('')
  if (!keys.length || typeof mode === 'number') return { symbol, token: symbol, label: '' }
  if (!Number.isInteger(bpm) || bpm < 20 || bpm > 300) return { symbol, token: '', label: 'BPM 확인' }
  const values = keys.map((key) => detectLength((key.end ?? now) - key.start, bpm, mode === 'dotted'))
  const first = values[0]
  if (values.every((value) => value === first))
    return { symbol, token: symbol + ':' + first.suffix, label: first.label }
  const parts = names.map((name, i) => name + ':' + values[i].suffix)
  return { symbol, token: '[' + parts.join(' ') + ']', label: values.map((v) => v.suffix).join(' · ') }
}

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

export function insertStep(score: TextScore, { from, to }: Selection, symbol: string, length?: number) {
  const left = score.text.slice(0, from)
  const right = score.text.slice(to)
  if (symbol === '-' && (!left.trim() || /(?:^|[\s|,])(?:R|쉼|\.)(?::\d+\.?)?\s*$/i.test(left)))
    throw Error('늘릴 음을 먼저 기록하세요.')
  // In a score with bar lines, an unqualified single note can fill the entire bar.
  const explicit = length !== undefined && (length !== score.division || score.text.includes('|'))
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
