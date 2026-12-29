import { pitch } from './performance'

export type PitchFrame = { time: number; midi: number | null }
export const frameMs = 20

// YIN's normalized difference finds the first repeating period, even when a
// harmonic is louder than the fundamental. Keep about 10 kHz for voice analysis.
export function voicePitch(samples: Float32Array, sampleRate: number) {
  const stride = Math.max(1, Math.floor(sampleRate / 10000))
  const rate = sampleRate / stride
  const maxLag = Math.ceil(rate / 75)
  const size = Math.min(Math.floor(samples.length / stride), Math.ceil(rate * 0.044))
  if (size < maxLag * 2) return null
  const signal = new Float32Array(size)
  let sum = 0
  let energy = 0
  let offset = samples.length - size * stride
  for (let i = 0; i < size; i++) {
    let value = 0
    for (let j = 0; j < stride; j++) value += samples[offset++]
    value /= stride
    signal[i] = value
    sum += value
    energy += value * value
  }
  if (energy / size - (sum / size) ** 2 < 0.004 ** 2) return null

  const difference = new Float32Array(maxLag + 1)
  let total = 0
  for (let lag = 1; lag <= maxLag; lag++) {
    let error = 0
    for (let i = maxLag; i < size; i++) error += (signal[i] - signal[i - lag]) ** 2
    total += error
    difference[lag] = total ? (error * lag) / total : 1
    const k = lag - 1
    if (k < 2 || difference[k] > 0.16 || difference[lag] < difference[k]) continue
    const curvature = difference[k - 1] + difference[lag] - 2 * difference[k]
    const fraction = curvature > 0 ? (difference[k - 1] - difference[lag]) / (2 * curvature) : 0
    const hz = rate / (k + fraction)
    return hz >= 75 && hz <= 1100 ? 69 + 12 * Math.log2(hz / 440) : null
  }
  return null
}

type Tone = { start: number; end: number; midi: number }

export function humTones(frames: PitchFrame[]) {
  const notes: Tone[] = []
  let current: Tone | undefined
  let count = 0
  function finish() {
    if (!current || count < 3 || current.end - current.start < 0.08) return
    const midi = Math.round(current.midi)
    const last = notes.at(-1)
    // Ignore short dropouts and slides while keeping distinctly repeated notes.
    if (last && midi === last.midi && current.start - last.end < 0.1) last.end = current.end
    else notes.push({ ...current, midi })
  }
  for (const { time, midi } of frames) {
    if (midi === null) continue
    if (!current || time - current.end > 0.07 || Math.abs(midi - current.midi) > 0.75) {
      finish()
      current = { start: time, end: time, midi }
      count = 0
    }
    current.midi += (midi - current.midi) / ++count
    current.end = time + frameMs / 1000
  }
  finish()
  return notes
}

// Quantize against the first sung onset, so rounding each note does not drift.
export function humText(notes: Tone[], bpm: number, beats: number, division: 8 | 16) {
  if (!notes.length) return ''
  const ticks = (time: number) => Math.round(((time - notes[0].start) * bpm * division) / 240)
  const bar = (beats * division) / 4
  const text: string[] = []
  let position = 0
  function write(symbol: string, until: number) {
    while (position < until) {
      if (position && position % bar === 0) text.push('|')
      const remaining = Math.min(until - position, bar - (position % bar))
      const base = 2 ** Math.floor(Math.log2(remaining))
      const dotted = base * 1.5 <= remaining
      text.push(symbol + ':' + division / base + (dotted ? '.' : ''))
      position += dotted ? base * 1.5 : base
      if (symbol !== 'R') symbol = '-'
    }
  }
  for (const [i, note] of notes.entries()) {
    write('R', ticks(note.start))
    const next = notes[i + 1]
    const end = next && next.start - note.end < 0.1 ? next.start : note.end
    write(pitch(note.midi), Math.max(position + 1, ticks(end)))
  }
  return text.join(' ')
}
