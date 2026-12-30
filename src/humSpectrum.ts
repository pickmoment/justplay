import FFT from 'fft.js'
import { voicePitch } from './humming'

export const windowSeconds = 0.1
export const maxVoices = 4

// Reuse the transform and buffers for the whole take. A longer window than
// YIN's separates nearby fundamentals, including thirds in the lower register.
export function createPitchDetector(rate: number) {
  const length = Math.round(rate * windowSeconds)
  const size = 2 ** Math.ceil(Math.log2(length * 1.5))
  const binHz = rate / size
  const fft = new FFT(size)
  const window = Float32Array.from({ length }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / length))
  const input = new Float32Array(size)
  const output = new Float32Array(size * 2)
  const power = new Float32Array(Math.ceil(2000 / binHz) + 1)
  let previous: number[] = []

  return (samples: Float32Array) => {
    const offset = samples.length - length
    if (offset < 0) return voicePitch(samples, rate)
    // The wide FFT window can still contain both sides of a short silent gap.
    // Check its center separately so a real break still creates a new attack.
    const center = offset + Math.floor(length / 2)
    const radius = Math.round(rate * 0.008)
    let energy = 0
    for (let i = center - radius; i < center + radius; i++) energy += samples[i] ** 2
    if (energy < 2 * radius * 0.001 ** 2) {
      previous = []
      return null
    }
    for (let i = 0; i < length; i++) input[i] = samples[offset + i] * window[i]
    fft.realTransform(output, input)
    let strongest = 0
    let total = 0
    for (let i = Math.floor(70 / binHz); i < power.length; i++) {
      const value = output[2 * i] ** 2 + output[2 * i + 1] ** 2
      power[i] = value
      strongest = Math.max(strongest, value)
      total += value
    }

    // A Hann-windowed sinusoid of amplitude A has peak magnitude A * length / 4.
    // Reject quiet and broadband frames before looking for harmonic families.
    const floor = ((0.003 * length) / 4) ** 2
    // An established pitch can fall below the onset threshold without ending.
    const sustainFloor = floor * 0.25
    if (strongest < (previous.length ? sustainFloor : floor) || strongest < total * binHz * 0.006) {
      previous = []
      return null
    }
    const threshold = Math.max(sustainFloor, strongest * 0.035 ** 2)
    const peaks: { hz: number; strength: number }[] = []
    for (let i = Math.floor(75 / binHz); i <= Math.ceil(1100 / binHz); i++) {
      const peak = power[i]
      if (peak < threshold || peak <= power[i - 1] || peak < power[i + 1]) continue
      // Interpolate the log spectrum so a pitch isn't rounded to an FFT bin.
      const left = Math.log(power[i - 1] / peak)
      const right = Math.log(power[i + 1] / peak)
      const hz = binHz * (i + (0.5 * (left - right)) / (left + right))
      if (hz < 75 || hz > 1100) continue
      peaks.push({ hz, strength: peak })
    }
    const roots: { hz: number; strength: number; held: boolean }[] = []
    const attack = Math.max(floor, strongest * 0.2 ** 2)
    // A pair of upper partials can outlast the fundamental in the bass.
    // Only infer a missing root if we actually heard it in the preceding frame.
    for (const hz of previous) {
      const partial = (n: number) =>
        peaks.some((p) => p.strength >= attack && Math.abs(p.hz / (hz * n) - 1) < 0.014)
      if (partial(2) && partial(3) && !peaks.some((p) => Math.abs(p.hz / hz - 1) < 0.035)) {
        peaks.push({ hz, strength: threshold })
      }
    }
    peaks.sort((a, b) => a.hz - b.hz)
    for (const peak of peaks) {
      let { hz, strength } = peak
      if (roots.some((r) => Math.abs(hz - Math.round(hz / r.hz) * r.hz) < Math.max(5, hz * 0.02))) continue
      // A piano fundamental can fade before its second harmonic. Retain weak
      // roots with octave support without letting low rumble claim higher notes.
      const held = previous.some((f) => Math.abs(f - hz) < hz * 0.035)
      const weak = strength < strongest * 0.12 ** 2
      if (!held && weak) continue
      const octave = peaks.find((p) => Math.abs(p.hz / hz - 2) < 0.07 && p.strength >= attack * 0.5)
      if (octave) {
        // When an upper octave takes over with a stronger second harmonic of
        // its own, release the fading bass instead of absorbing the new note.
        if (weak && peaks.some((p) => Math.abs(p.hz / octave.hz - 2) < 0.04 && p.strength > octave.strength))
          continue
        if (octave.strength > strength) hz = octave.hz / 2
        strength += octave.strength
      }
      const third = peaks.some((p) => Math.abs(p.hz / hz - 3) < 0.05 && p.strength >= attack)
      const sustain = Math.max(sustainFloor, strongest * (octave || third ? 0.09 : 0.12) ** 2)
      if (strength >= (held ? sustain : attack)) roots.push({ hz, strength, held })
    }
    previous = roots
      .sort((a, b) => b.strength - a.strength)
      .slice(0, maxVoices)
      .map((r) => r.hz)
    if (previous.length > 1) {
      return previous.map((hz) => 69 + 12 * Math.log2(hz / 440)).sort((a, b) => a - b)
    }
    // Align the shorter monophonic analysis with the center of the spectrum.
    const end = samples.length - Math.round((rate * (windowSeconds - 0.044)) / 2)
    const pitch = voicePitch(samples.subarray(0, end), rate)
    if (pitch === null && roots[0]?.held && strongest < floor) return 69 + 12 * Math.log2(roots[0].hz / 440)
    return pitch
  }
}
