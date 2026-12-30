import { pitch } from './performance'

export type PitchFrame = { time: number; midi: number | null }
export const frameMs = 20

// YIN's normalized difference finds repeating periods. Keep at least
// 16 samples per cycle near the top of a singer's range for interpolation.
export function voicePitch(samples: Float32Array, sampleRate: number) {
  const stride = Math.max(1, Math.floor(sampleRate / 16000))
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
  if (energy / size - (sum / size) ** 2 < 0.002 ** 2) return null

  const difference = new Float32Array(maxLag + 1)
  let total = 0
  let period = 0
  let best = 0.18
  for (let lag = 1; lag <= maxLag; lag++) {
    let error = 0
    for (let i = maxLag; i < size; i++) error += (signal[i] - signal[i - lag]) ** 2
    total += error
    difference[lag] = total ? (error * lag) / total : 1
    const k = lag - 1
    if (k < 2 || difference[k] > best || difference[lag] < difference[k] || difference[k - 1] <= difference[k])
      continue
    const curvature = difference[k - 1] + difference[lag] - 2 * difference[k]
    const fraction = curvature > 0 ? (difference[k - 1] - difference[lag]) / (2 * curvature) : 0
    const candidate = k + fraction
    // A strong overtone may give a plausible half period. Only favor its
    // multiple when the longer period is a substantially closer match.
    const errorAtMinimum = difference[k] - 0.5 * curvature * fraction ** 2
    if (period) {
      const multiple = candidate / period
      if (Math.abs(multiple - Math.round(multiple)) > 0.08 || errorAtMinimum > best * 0.4) continue
    }
    period = candidate
    best = errorAtMinimum
    if (best < 0.025) break
  }
  const hz = rate / period
  return hz >= 75 && hz <= 1100 ? 69 + 12 * Math.log2(hz / 440) : null
}

type Tone = { start: number; end: number; midi: number }
type Voiced = { time: number; midi: number }

// Find the least-cost pitch sequence across one continuous phrase. Changing
// pitch must outweigh several frames of drift, but a genuine half step can win.
function phraseTones(frames: Voiced[], notes: Tone[]) {
  if (frames.length < 3) return
  const low = 38 // D2, just below the detector's 75 Hz lower bound
  const count = 85 - low + 1
  const cost = new Float64Array(count)
  const previous = new Uint8Array(frames.length * count)
  let best = 0
  for (let i = 0; i < frames.length; i++) {
    const change = cost[best] + 2.5
    const last = best
    for (let k = 0; k < count; k++) {
      const jump = change < cost[k]
      previous[i * count + k] = jump ? last : k
      const error = frames[i].midi - (low + k)
      cost[k] = (jump ? change : cost[k]) + Math.min(1.6, error * error)
      if (k === 0 || cost[k] < cost[best]) best = k
    }
  }
  for (let i = frames.length - 1; i >= 0; i--) {
    frames[i].midi = low + best
    best = previous[i * count + best]
  }
  let start = 0
  for (let i = 1; i <= frames.length; i++) {
    if (frames[i]?.midi === frames[start].midi) continue
    const first = frames[start]
    const end = frames[i - 1].time + frameMs / 1000
    if (i - start >= 3 && end - first.time >= 0.07) {
      const last = notes.at(-1)
      if (start > 0 && last?.midi === first.midi && first.time - last.end < 0.08) last.end = end
      else notes.push({ start: first.time, midi: first.midi, end })
    }
    start = i
  }
}

export function humTones(frames: PitchFrame[]) {
  const notes: Tone[] = []
  let phrase: Voiced[] = []
  for (const { time, midi } of frames) {
    if (midi === null) continue
    const last = phrase.at(-1)
    if (last && time - last.time > 0.075) {
      phraseTones(phrase, notes)
      phrase = []
    }
    phrase.push({ time, midi })
  }
  phraseTones(phrase, notes)
  return notes
}

// A singer may keep a steady beat a little off the selected BPM. Fit the
// grid to the whole set of onsets, favoring the chosen tempo for ambiguous takes.
function tickLength(notes: Tone[], expected: number) {
  if (notes.length < 5) return expected
  let best = Infinity
  let length = expected
  for (let step = -70; step <= 70; step++) {
    const candidate = expected * (1 + step / 1000)
    let cost = 0
    for (const note of notes) {
      const tick = (note.start - notes[0].start) / candidate
      cost += (tick - Math.round(tick)) ** 2
    }
    cost = cost / notes.length + 4 * (step / 1000) ** 2
    if (cost < best) {
      best = cost
      length = candidate
    }
  }
  return length
}

// Quantize against the first sung onset, so rounding each note does not drift.
export function humText(notes: Tone[], bpm: number, quartersPerBar: number, division: 8 | 16) {
  if (!notes.length) return ''
  const tick = tickLength(notes, 240 / (bpm * division))
  const ticks = (time: number) => Math.round((time - notes[0].start) / tick)
  const bar = (quartersPerBar * division) / 4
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
    // A short breath separates attacks without necessarily occupying a rest
    // on the chosen grid. Keep longer gaps, including intentional eighth rests.
    const end = next && next.start - note.end < Math.max(0.085, tick * 0.7) ? next.start : note.end
    write(pitch(note.midi), Math.max(position + 1, ticks(end)))
  }
  return text.join(' ')
}
