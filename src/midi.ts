import { uid } from './project'
import { audible, position, tracks, type Note, type Project, type Track } from './types'
import { daegeum, keyboardSound, panFlute, soundProgram, soundStyle } from './keyboardSounds'

const encoder = new TextEncoder()
const decoder = new TextDecoder()
const ticksPerBeat = 960
const channel: Record<Track, number> = { piano: 0, guitar: 1, bass: 2, drums: 9 }
const program: Record<Track, number> = { piano: 0, guitar: 24, bass: 33, drums: 0 }
const trackNames: Record<Track, string> = {
  piano: 'Grand Piano',
  guitar: 'Guitar',
  bass: 'Bass',
  drums: 'Drums',
}
const invalidMidi = () => new Error('지원하는 표준 MIDI 파일을 선택해 주세요.')

// GM has Pan Flute (75) and Shakuhachi (77), but no dedicated daegeum.
function midiProgram(bank: number) {
  if (bank === panFlute) return 75
  if (bank === daegeum) return 77
  return bank
}

function midiStyle(program: number, trackName: string) {
  // Track names distinguish older JustPlay exports using the same GM numbers.
  if (program === 75) return soundStyle(trackName === '대금' ? daegeum : panFlute)
  if (program === 77 && trackName !== '대나무 피리') return soundStyle(daegeum)
  return soundStyle(keyboardSound(program).program)
}

function integer(value: number, size: number): number[] {
  return Array.from({ length: size }, (_, index) => (value >>> (8 * (size - index - 1))) & 255)
}

function variable(value: number): number[] {
  const result = [value & 127]
  while ((value >>= 7) > 0) result.unshift((value & 127) | 128)
  return result
}

function meta(type: number, bytes: number[] | Uint8Array): number[] {
  return [255, type, ...variable(bytes.length), ...bytes]
}

type Event = { tick: number; bytes: number[]; priority: number }

function chunk(label: string, bytes: number[]): Uint8Array<ArrayBuffer> {
  const result = new Uint8Array(8 + bytes.length)
  result.set(encoder.encode(label))
  result.set(integer(bytes.length, 4), 4)
  result.set(bytes, 8)
  return result
}

function midiTrack(events: Event[], endTick: number): Uint8Array<ArrayBuffer> {
  const bytes: number[] = []
  let tick = 0
  for (const event of events.sort((a, b) => a.tick - b.tick || a.priority - b.priority)) {
    bytes.push(...variable(event.tick - tick), ...event.bytes)
    tick = event.tick
  }
  bytes.push(...variable(Math.max(0, endTick - tick)), 255, 47, 0)
  return chunk('MTrk', bytes)
}

export function writeMidi(project: Project & { meter?: { beats: number; measures: number } }): Blob {
  const { beats, measures } = project.meter ?? { beats: 4, measures: project.bars }
  const endTick = measures * beats * ticksPerBeat
  const conductor = midiTrack(
    [
      { tick: 0, priority: 0, bytes: meta(3, encoder.encode(project.name)) },
      { tick: 0, priority: 0, bytes: meta(81, integer(Math.round(60_000_000 / project.bpm), 3)) },
      { tick: 0, priority: 0, bytes: meta(88, [beats, 2, 24, 8]) },
    ],
    endTick,
  )
  // Give every simultaneous keyboard sound its own channel, reserving 1, 2 and 9
  // for guitar, bass and percussion. A program change must not retune a held chord.
  const pianoChannels = [0, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15]
  const programs = [
    ...new Set(project.notes.filter((n) => n.track === 'piano').map((n) => soundProgram(n.style))),
  ]
  const parts = tracks
    .filter((track) => audible(project.mixer, track))
    .flatMap((track) => {
      const voices = track === 'piano' && programs.length ? programs : [program[track]]
      return voices.map((voice, i) => ({
        track,
        voice,
        midiChannel: track === 'piano' ? pianoChannels[i % pianoChannels.length] : channel[track],
        port: Math.floor(i / pianoChannels.length),
      }))
    })
    .map(({ track, voice, midiChannel, port }) => {
      const name = track === 'piano' && voice ? keyboardSound(voice).name : trackNames[track]
      const events: Event[] = [
        { tick: 0, priority: 0, bytes: meta(3, encoder.encode(name)) },
        // Use a separate MIDI port when all available keyboard channels are occupied.
        ...(port ? [{ tick: 0, priority: 0, bytes: meta(0x21, [port]) }] : []),
        { tick: 0, priority: 0, bytes: [0xb0 | midiChannel, 7, Math.round(127 * project.mixer[track].volume)] },
      ]
      if (track !== 'drums')
        events.push({ tick: 0, priority: 0, bytes: [0xc0 | midiChannel, midiProgram(voice)] })
      for (const note of project.notes) {
        if (note.track !== track || note.velocity <= 0) continue
        if (track === 'piano' && soundProgram(note.style) !== voice) continue
        const tick = Math.min(endTick - 1, Math.round(position(note, project) * ticksPerBeat))
        const offTick = Math.min(endTick, tick + Math.max(1, Math.round(note.duration * ticksPerBeat)))
        events.push({
          tick,
          priority: 2,
          bytes: [0x90 | midiChannel, note.midi, Math.max(1, Math.round(note.velocity * 127))],
        })
        events.push({ tick: offTick, priority: 1, bytes: [0x80 | midiChannel, note.midi, 0] })
      }
      return midiTrack(events, endTick)
    })
  const header = chunk('MThd', [0, 1, ...integer(1 + parts.length, 2), ...integer(ticksPerBeat, 2)])
  return new Blob([header, conductor, ...parts], { type: 'audio/midi' })
}

class Reader {
  private cursor = 0

  constructor(private readonly bytes: Uint8Array) {}

  get remaining(): number {
    return this.bytes.length - this.cursor
  }

  take(length: number): Uint8Array {
    if (length > this.remaining) throw invalidMidi()
    const start = this.cursor
    this.cursor += length
    return this.bytes.subarray(start, this.cursor)
  }

  byte(): number {
    if (this.remaining === 0) throw invalidMidi()
    return this.bytes[this.cursor++]
  }

  dataByte(): number {
    const value = this.byte()
    if (value >= 128) throw invalidMidi()
    return value
  }

  int(size: number): number {
    let result = 0
    for (let index = 0; index < size; index++) result = result * 256 + this.byte()
    return result
  }

  variable(): number {
    let result = 0
    for (let index = 0; index < 4; index++) {
      const byte = this.byte()
      result = result * 128 + (byte & 127)
      if (byte < 128) return result
    }
    throw invalidMidi()
  }
}

type RawNote = { tick: number; end: number; midi: number; velocity: number; program: number; channel: number }
type PendingNote = Omit<RawNote, 'end'>
type TrackData = {
  name: string
  endTick: number
  tempos: { tick: number; bpm: number }[]
  notes: RawNote[]
  volumes: (number | undefined)[]
  pedals: { tick: number; channel: number; down: boolean }[]
}

function parseTrack(reader: Reader): TrackData {
  const result: TrackData = { name: '', endTick: 0, tempos: [], notes: [], volumes: [], pedals: [] }
  const programs = new Uint8Array(16)
  const pending = new Map<number, { notes: PendingNote[]; index: number }>()
  let tick = 0
  let running = 0

  while (reader.remaining > 0) {
    tick += reader.variable()
    const first = reader.byte()
    if (first === 255) {
      running = 0
      const type = reader.byte()
      const bytes = reader.take(reader.variable())
      if (type === 47) break
      if (type === 3) result.name ||= decoder.decode(bytes).trim()
      if (type === 81 && bytes.length === 3) {
        const microseconds = bytes[0] * 65_536 + bytes[1] * 256 + bytes[2]
        if (microseconds > 0) result.tempos.push({ tick, bpm: 60_000_000 / microseconds })
      }
      continue
    }
    if (first === 240 || first === 247) {
      running = 0
      reader.take(reader.variable())
      continue
    }

    if (first >= 128) running = first
    if (running < 128 || running >= 240) throw invalidMidi()
    const command = running & 240
    const midiChannel = running & 15
    const data = first >= 128 ? reader.dataByte() : first
    const value = command === 192 || command === 208 ? 0 : reader.dataByte()
    if (command === 192) programs[midiChannel] = data
    if (command === 176 && data === 7) result.volumes[midiChannel] ??= value / 127
    if (command === 176 && data === 64) result.pedals.push({ tick, channel: midiChannel, down: value >= 64 })
    const key = midiChannel * 128 + data
    if (command === 144 && value > 0) {
      const queue = pending.get(key) ?? { notes: [], index: 0 }
      queue.notes.push({
        tick,
        midi: data,
        velocity: value / 127,
        program: programs[midiChannel],
        channel: midiChannel,
      })
      pending.set(key, queue)
    } else if (command === 128 || command === 144) {
      const queue = pending.get(key)
      if (queue) {
        const start = queue.notes[queue.index++]
        result.notes.push({ ...start, end: Math.max(start.tick + 1, tick) })
        if (queue.index === queue.notes.length) pending.delete(key)
      }
    }
  }

  for (const queue of pending.values()) {
    for (const note of queue.notes.slice(queue.index)) {
      result.notes.push({ ...note, end: Math.max(note.tick + 1, tick) })
    }
  }
  result.endTick = tick
  return result
}

function projectTrack(note: RawNote, name: string): Track {
  if (note.channel === 9) return 'drums'
  if (note.program >= 32 && note.program < 40) return 'bass'
  if (note.program >= 24 && note.program < 32) return 'guitar'
  if (/drum|percussion/i.test(name)) return 'drums'
  if (/bass/i.test(name)) return 'bass'
  if (/guitar/i.test(name)) return 'guitar'
  return 'piano'
}

function parseMidi(bytes: ArrayBuffer) {
  const reader = new Reader(new Uint8Array(bytes))
  if (decoder.decode(reader.take(4)) !== 'MThd') throw invalidMidi()
  const header = new Reader(reader.take(reader.int(4)))
  const format = header.int(2)
  const count = header.int(2)
  const division = header.int(2)
  if (format > 1 || count === 0 || (format === 0 && count !== 1) || division === 0 || division >= 0x8000) {
    throw invalidMidi()
  }

  const parts: TrackData[] = []
  while (parts.length < count) {
    const label = decoder.decode(reader.take(4))
    const data = reader.take(reader.int(4))
    if (label === 'MTrk') parts.push(parseTrack(new Reader(data)))
  }
  const tempos = parts.flatMap((part) => part.tempos).sort((a, b) => a.tick - b.tick)
  return { parts, division, tempos }
}

export function readMidi(bytes: ArrayBuffer): {
  name?: string
  bpm: number
  bars: number
  notes: Note[]
  volumes: Partial<Record<Track, number>>
} {
  const { parts, division, tempos } = parseMidi(bytes)
  const tempo = tempos[0]?.bpm ?? 120
  const bpm = Math.round(Math.min(240, Math.max(40, tempo)) * 100) / 100
  const notes: Note[] = []
  const volumes: Partial<Record<Track, number>> = {}
  let endTick = 0
  for (const part of parts) {
    endTick = Math.max(endTick, part.endTick)
    const trackName = part.notes.some((note) => note.channel !== part.notes[0].channel) ? '' : part.name
    for (const note of part.notes) {
      endTick = Math.max(endTick, note.end)
      const track = projectTrack(note, trackName)
      volumes[track] ??= part.volumes[note.channel]
      notes.push({
        id: uid(),
        track,
        style: track === 'piano' ? midiStyle(note.program, trackName) : undefined,
        midi: note.midi,
        start: note.tick / division,
        duration: (note.end - note.tick) / division,
        velocity: note.velocity,
      })
    }
  }
  const bars = Math.max(1, Math.ceil(endTick / (division * 4)))
  if (bars > 64) throw new Error('64마디 이하의 MIDI 파일을 선택해 주세요.')
  const name = !parts[0].notes.length ? parts[0].name : undefined
  return { name, bpm, bars, notes: notes.sort((a, b) => a.start - b.start), volumes }
}

// Piano practice plays the original timeline in seconds, independent of the studio's bar grid.
export type PerformanceNote = Pick<Note, 'track' | 'midi' | 'start' | 'duration' | 'velocity' | 'style'> & {
  part: string
}

export function readPerformance(bytes: ArrayBuffer): PerformanceNote[] {
  const { parts, division, tempos } = parseMidi(bytes)
  const clock = [{ tick: 0, time: 0, rate: 0.5 / division }]
  for (const { tick, bpm } of tempos) {
    const prev = clock.at(-1)!
    clock.push({ tick, time: prev.time + (tick - prev.tick) * prev.rate, rate: 60 / bpm / division })
  }
  function after(events: { tick: number }[], tick: number) {
    let lo = 0,
      hi = events.length
    while (lo < hi) {
      const mid = (lo + hi) >>> 1
      if (events[mid].tick <= tick) lo = mid + 1
      else hi = mid
    }
    return lo
  }
  function seconds(tick: number) {
    const segment = clock[after(clock, tick) - 1]
    return segment.time + (tick - segment.tick) * segment.rate
  }
  const notes: PerformanceNote[] = []
  for (const [i, part] of parts.entries()) {
    const channels = new Set(part.notes.map((n) => n.channel))
    for (const channel of channels) {
      const pedal = part.pedals
        .filter((p) => p.channel === channel)
        .filter((p, j, list) => !j || p.down !== list[j - 1].down)
      const name = i + 1 + ' · ' + (part.name || '트랙') + (channels.size > 1 ? ' Ch.' + (channel + 1) : '')
      for (const n of part.notes) {
        if (n.channel !== channel) continue
        const track = projectTrack(n, channels.size === 1 ? part.name : '')
        const at = after(pedal, n.end)
        const end = track !== 'drums' && pedal[at - 1]?.down ? (pedal[at]?.tick ?? part.endTick) : n.end
        const start = seconds(n.tick)
        notes.push({
          track,
          part: name,
          style: track === 'piano' ? midiStyle(n.program, channels.size === 1 ? part.name : '') : undefined,
          midi: n.midi,
          start,
          duration: seconds(Math.max(n.end, end)) - start,
          velocity: n.velocity * (part.volumes[channel] ?? 1),
        })
      }
    }
  }
  return notes.sort((a, b) => a.start - b.start)
}
