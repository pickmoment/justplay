import { audible, tracks, type Mixer, type Track } from './types'
import { drumGain, drumKey, type DrumVolumes } from './drums'
import {
  keyboardSample,
  keyboardSampleRate,
  keyboardSound,
  keyboardSounds,
  loadKeyboardSounds,
  soundProgram,
} from './keyboardSounds'

// Decoded buffers are reusable across the live and offline contexts.
const roots = {
  piano: [60, 63, 66, 69, 72, 75, 78, 81, 84, 57, 54, 51, 48, 42, 36, 30, 24, 90, 96, 102, 108],
  guitar: Array.from({ length: 35 }, (_, i) => 40 + i),
  bass: [28, 31, 34, 37, 40, 43, 46, 49, 52],
  drums: [36, 37, 38, 40, 42, 44, 45, 46, 47, 49, 50, 51, 53],
}
const samples = new Map<string, AudioBuffer>()
const banks = new Map<number, AudioBuffer[]>()
const fetching = new Map<number, Promise<void>>()
let bankDecoder: OfflineAudioContext | undefined
export function loadKeyboardBank(program: number) {
  if (!program || banks.has(program)) return Promise.resolve()
  const pending = fetching.get(program)
  if (pending) return pending
  const request = (async () => {
    const response = await fetch(import.meta.env.BASE_URL + 'sounds/keys-' + program + '.mp3')
    if (!response.ok) throw new Error('Missing keyboard bank ' + program)
    const ctx = (bankDecoder ??= new OfflineAudioContext(1, 1, keyboardSampleRate))
    const bank = await ctx.decodeAudioData(await response.arrayBuffer())
    // Separate slots so slowing down a short instrument can never play the next attack.
    const frames = 3 * ctx.sampleRate
    const count = keyboardSample(program, 127).index + 1
    if (bank.length < count * frames - 512) throw new Error('Incomplete keyboard bank ' + program)
    const sounds = Array.from({ length: count }, (_, i) => {
      const sound = ctx.createBuffer(1, frames, ctx.sampleRate)
      bank.copyFromChannel(sound.getChannelData(0), 0, i * frames)
      return sound
    })
    banks.set(program, sounds)
  })().finally(() => fetching.delete(program))
  fetching.set(program, request)
  return request
}
const drumLayers = ['38-ghost', '38-soft', '38-hard', '42-soft', '42-hard']
function drumLayer(key: number, v: number) {
  if (key === 38 && v < 0.36) return '38-ghost'
  if (key === 38 || key === 42) {
    if (v < 0.57) return key + '-soft'
    if (v >= 0.89) return key + '-hard'
  }
  return String(key)
}
let loading: Promise<void> | undefined

export async function preloadSamples(context?: BaseAudioContext): Promise<void> {
  if (loading) return loading
  const decoder = context ?? new OfflineAudioContext(2, 1, 44100)
  const { main, left } = loadKeyboardSounds()
  const queue = [
    ...[...new Set([main, left])].filter(Boolean).map((n) => 'keys-' + n),
    ...drumLayers.map((n) => 'drums-' + n),
    ...tracks.flatMap((t) => roots[t].map((n) => t + '-' + n)),
    ...keyboardSounds
      .filter((s) => s.program && s.program !== main && s.program !== left)
      .map((s) => 'keys-' + s.program),
  ].filter((k) => !samples.has(k))
  const failed: string[] = []
  // Bound the number of simultaneous decodes on mobile browsers.
  async function worker() {
    while (queue.length) {
      const key = queue.shift()!
      try {
        if (key.startsWith('keys-')) {
          await loadKeyboardBank(Number(key.slice(5)))
          continue
        }
        const response = await fetch(import.meta.env.BASE_URL + 'sounds/' + key + '.mp3')
        if (!response.ok) throw new Error(key)
        samples.set(key, await decoder.decodeAudioData(await response.arrayBuffer()))
      } catch {
        failed.push(key)
      }
    }
  }
  loading = Promise.all(Array.from({ length: 6 }, worker)).then(() => {
    if (failed.length) {
      loading = undefined
      throw new Error('Could not decode ' + failed.join(', '))
    }
  })
  return loading
}

const level = { piano: 0.64, guitar: 0.39, bass: 0.46, drums: 0.71 }
const drumLevel: Record<number, number> = {
  38: 1.14,
  39: 1,
  40: 1.26,
  42: 0.99,
  44: 0.75,
  46: 0.77,
  49: 0.45,
  51: 1.08,
  53: 0.79,
}
const pitch = (n: number) => Math.pow(2, n / 12)
type VoiceGroup = 'live' | 'sequence' | 'loop'
type Voice = { hat: number; start: number; cut: (when: number) => void; group: VoiceGroup }

// Seeded noise keeps the clap and percussion transients identical in a WAV bounce.
function noiseBuffer(ctx: BaseAudioContext, clap = false) {
  const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * (clap ? 0.38 : 1.5)), ctx.sampleRate)
  let seed = 131
  const data = buffer.getChannelData(0)
  for (let i = 0; i < data.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0
    const t = i / ctx.sampleRate
    const envelope = t < 0.0315 ? Math.exp(-260 * (t % 0.0105)) : Math.exp(-20 * (t - 0.0315))
    data[i] = (seed / 2147483648) * (clap ? envelope : 1)
  }
  return buffer
}

export class Engine {
  private readonly ctx: BaseAudioContext
  private readonly master: GainNode
  private readonly buses: Record<Track, GainNode>
  private readonly drumBuses = new Map<number, GainNode>()
  private readonly voices = new Set<Voice>()
  private readonly hats = new Set<Voice>()
  private noise?: AudioBuffer
  private clap?: AudioBuffer

  constructor(
    context: BaseAudioContext,
    private drumVolumes: DrumVolumes = {},
  ) {
    this.ctx = context
    this.master = context.createGain()
    // A static soft knee leaves quiet notes untouched and adds no look-ahead latency.
    const limiter = context.createWaveShaper()
    limiter.curve = Float32Array.from({ length: 4097 }, (_, i) => {
      const x = (i - 2048) / 1024
      return Math.abs(x) < 0.65 ? x : Math.sign(x) * (0.65 + 0.34 * Math.tanh((Math.abs(x) - 0.65) / 0.34))
    })
    const pad = context.createGain()
    pad.gain.value = 0.5
    this.master.connect(pad).connect(limiter).connect(context.destination)
    this.buses = Object.fromEntries(
      tracks.map((t) => {
        const bus = context.createGain()
        bus.connect(this.master)
        return [t, bus]
      }),
    ) as Record<Track, GainNode>
  }

  load() {
    return preloadSamples(this.ctx)
  }

  private adjust(gain: AudioParam, value: number) {
    const now = this.ctx.currentTime
    gain.cancelScheduledValues(now)
    if (!this.voices.size) gain.setValueAtTime(value, now)
    else gain.setTargetAtTime(value, now, 0.005)
  }
  setMixer(mixer: Mixer) {
    for (const t of tracks) this.adjust(this.buses[t].gain, audible(mixer, t) ? mixer[t].volume : 0)
  }
  setMaster(volume: number) {
    this.adjust(this.master.gain, volume)
  }
  setDrumVolumes(levels: DrumVolumes) {
    this.drumVolumes = levels
    for (const [key, bus] of this.drumBuses) this.adjust(bus.gain, drumGain(levels, key))
  }
  private drumBus(key: number) {
    let bus = this.drumBuses.get(key)
    if (!bus) {
      bus = this.ctx.createGain()
      bus.gain.value = drumGain(this.drumVolumes, key)
      bus.connect(this.buses.drums)
      this.drumBuses.set(key, bus)
    }
    return bus
  }

  private trackVoice(
    source: AudioScheduledSourceNode,
    gate: GainNode,
    start: number,
    hat: number,
    group: VoiceGroup,
  ) {
    let end = Infinity
    const fade = (when: number, decay: number) => {
      if (when >= end) return
      gate.gain.cancelScheduledValues(when)
      gate.gain.setTargetAtTime(0, when, decay)
      end = when <= start ? when : when + 7 * decay
      source.stop(end)
    }
    const voice = { start, hat, group, cut: (at: number) => fade(at, 0.003) }
    source.onended = () => {
      this.voices.delete(voice)
      this.hats.delete(voice)
      gate.disconnect()
    }
    if (hat) {
      // Live hits can arrive before hits already scheduled by the transport.
      for (const other of this.hats) {
        if (other.hat === 46 && other.start <= start) other.cut(start)
        if (hat === 46 && other.start > start) voice.cut(other.start)
        if (other.start <= this.ctx.currentTime || other.start + 2 < start) this.hats.delete(other)
      }
      this.hats.add(voice)
    }
    this.voices.add(voice)
    return fade
  }

  stop(at = this.ctx.currentTime) {
    for (const voice of this.voices) voice.cut(at)
    this.voices.clear()
    this.hats.clear()
  }

  private stopGroup(group: VoiceGroup, futureOnly: boolean, now: number) {
    for (const voice of this.voices)
      if (voice.group === group && (!futureOnly || voice.start >= now)) {
        voice.cut(now)
        this.hats.delete(voice)
      }
  }
  stopLoop(futureOnly = false, now = this.ctx.currentTime) {
    this.stopGroup('loop', futureOnly, now)
  }
  cancelSequence(now: number) {
    this.stopGroup('sequence', true, now)
  }
  click(at: number, accent: boolean, loop = false) {
    const osc = this.ctx.createOscillator()
    const env = this.ctx.createGain()
    const gate = this.ctx.createGain()
    osc.frequency.value = accent ? 1670 : 1090
    env.gain.setValueAtTime(accent ? 0.26 : 0.2, at)
    env.gain.exponentialRampToValueAtTime(0.0001, at + 0.046)
    osc.connect(env).connect(gate).connect(this.master)
    osc.start(at)
    osc.stop(at + 0.05)
    this.trackVoice(osc, gate, at, 0, loop ? 'loop' : 'sequence')
  }

  play(
    track: Track,
    midi: number,
    velocity: number,
    at: number,
    duration?: number,
    style?: string,
    loop = false,
  ) {
    const ctx = this.ctx
    const drum = track === 'drums'
    const mute = style === 'mute'
    const slap = style === 'slap'
    const guitar = track === 'guitar'
    const slide = guitar && /^slide:-?[1-7]$/.test(style ?? '') ? Number(style!.slice(6)) : 0
    const connected = guitar && (style === 'legato' || slide !== 0)
    const v = Math.max(0, Math.min(1, velocity))
    const key = drum ? drumKey(midi) : midi
    const program = track === 'piano' ? soundProgram(style) : 0
    const bank = banks.get(program)
    const slot = bank && keyboardSample(program, midi)
    const root =
      slot?.root ??
      (drum ? key : roots[track].reduce((a, b) => (Math.abs(a - key) <= Math.abs(b - key) ? a : b)))
    const buffer = slot
      ? bank[slot.index]
      : drum && key === 39
        ? (this.clap ??= noiseBuffer(ctx, true))
        : ((drum ? samples.get('drums-' + drumLayer(key, v)) : undefined) ?? samples.get(track + '-' + root))
    const tone = ctx.createBiquadFilter()
    const env = ctx.createGain()
    const gate = ctx.createGain()
    env.gain.value = level[track] * v ** 1.15 * (drum ? (drumLevel[key] ?? 1) : 1)
    tone.Q.value = -0.7
    const hz = 440 * pitch(midi - 69)
    const cutoff = drum
      ? 5000 + v * 15000
      : mute
        ? guitar
          ? 1100 + v * 1550
          : 950
        : slap
          ? 12500
          : track === 'bass'
            ? 560 + 2450 * v ** 2
            : guitar
              ? 650 + 12300 * v ** 2.6 + hz * 1.7
              : 1300 + 11800 * v ** 2 + hz * 1.5
    tone.frequency.value = Math.min(cutoff, ctx.sampleRate * 0.48)
    if (guitar && (style === 'strum-down' || style === 'strum-up')) {
      // A brief, bright pick attack gives way to the warmer sound of the ringing string.
      const edge = style === 'strum-up' ? 1800 : 1100
      tone.frequency.setValueAtTime(Math.min(cutoff * 1.16 + edge, ctx.sampleRate * 0.48), at)
      tone.frequency.setTargetAtTime(cutoff * 0.82, at + 0.008, 0.038)
    }
    tone
      .connect(env)
      .connect(gate)
      .connect(drum ? this.drumBus(key) : this.buses[track])
    let source: AudioScheduledSourceNode
    if (buffer) {
      const sample = ctx.createBufferSource()
      source = sample
      sample.buffer = buffer
      sample.playbackRate.value = pitch(key - root)
      if (slot?.sustain) {
        // Loop in source time. Pitch shifting already scales both boundaries.
        sample.loop = true
        sample.loopStart = 1.05
        sample.loopEnd = slot.loopEnd
      }
      if (guitar) {
        if (connected) {
          // Skip the pick attack and crossfade with the previous fret.
          const target = env.gain.value
          env.gain.setValueAtTime(0, at)
          env.gain.linearRampToValueAtTime(target, at + 0.009)
          if (slide) {
            sample.detune.setValueAtTime(slide * 100, at)
            sample.detune.linearRampToValueAtTime(0, at + Math.min(0.075, 0.021 + 0.011 * Math.abs(slide)))
          }
        } else {
          sample.detune.setValueAtTime(7 * v, at)
          sample.detune.setTargetAtTime(0, at, 0.017)
        }
        if (mute) {
          tone.frequency.setTargetAtTime(420 + hz, at + 0.009, 0.014)
          env.gain.setTargetAtTime(0, at + 0.021, 0.039)
        }
      }
      if (slap) {
        sample.detune.setValueAtTime(235, at)
        sample.detune.setTargetAtTime(0, at, 0.007)
        env.gain.setValueAtTime(env.gain.value * 1.6, at)
        env.gain.setTargetAtTime(level.bass * v, at + 0.012, 0.014)
      }
      if (drum && key === 39) {
        tone.type = 'bandpass'
        tone.frequency.value = 1650
        tone.Q.value = 0.9
      }
      sample.connect(tone)
      sample.start(at, connected ? 0.052 : 0)
    } else {
      source = this.synthesize(track, key, hz, at, tone, env)
    }
    const fade = this.trackVoice(
      source,
      gate,
      at,
      drum && (key === 46 || key === 42 || key === 44) ? key : 0,
      loop ? 'loop' : duration === undefined ? 'live' : 'sequence',
    )
    const release = (when = ctx.currentTime, mode?: 'cancel') => {
      if (when < at || mode === 'cancel') {
        fade(when, 0.003)
        return
      }
      if (!drum)
        fade(
          Math.max(at + 0.031, when),
          mute ? 0.012 : track === 'piano' ? keyboardSound(program).release : track === 'bass' ? 0.019 : 0.016,
        )
    }
    if (duration !== undefined || mute) release(at + Math.min(duration ?? Infinity, mute ? 0.095 : Infinity))
    return release
  }

  // A playable fallback while the local recordings are being decoded.
  private synthesize(track: Track, key: number, hz: number, at: number, tone: BiquadFilterNode, env: GainNode) {
    const drum = track === 'drums'
    const drumPitch: Record<number, number> = { 36: 55, 37: 690, 45: 107, 47: 145, 50: 178 }
    const duration = drum
      ? key === 49 || key === 51 || key === 53
        ? 1.5
        : key === 46
          ? 0.9
          : key === 42 || key === 44 || key === 37
            ? 0.13
            : 0.44
      : track === 'guitar'
        ? 2.4
        : 5.5
    let source: AudioScheduledSourceNode
    if (drum && !drumPitch[key]) {
      const noise = this.ctx.createBufferSource()
      noise.buffer = this.noise ??= noiseBuffer(this.ctx)
      tone.type = key === 38 || key === 40 ? 'bandpass' : 'highpass'
      tone.frequency.value = key === 38 ? 1600 : key === 40 ? 2400 : 4900
      tone.Q.value = 0.72
      source = noise
    } else {
      const osc = this.ctx.createOscillator()
      osc.type = drum ? 'sine' : track === 'guitar' ? 'sawtooth' : 'triangle'
      osc.frequency.value = hz
      if (drum) {
        osc.frequency.setValueAtTime(drumPitch[key] * 3, at)
        osc.frequency.setTargetAtTime(drumPitch[key], at, 0.018)
      }
      source = osc
    }
    const peak = env.gain.value * (drum ? 0.68 : 0.4)
    env.gain.setValueAtTime(0, at)
    env.gain.linearRampToValueAtTime(peak, at + 0.003)
    env.gain.setTargetAtTime(0, at + 0.008, duration / 6)
    source.connect(tone)
    source.start(at)
    source.stop(at + duration)
    return source
  }
}
