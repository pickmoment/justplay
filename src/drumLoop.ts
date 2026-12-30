import { emptyProject, uid } from './project'
import { drumPreferences, saveDrumPreferences } from './drums'
import { stepOf } from './loopPattern'
import { NoteSchedule } from './noteSchedule'
import type { Note, Project } from './types'

type LoopAudio = {
  ready: () => boolean
  time: () => number
  play: (note: Note, when: number) => void
  click: (when: number, accent: boolean) => void
  silence: (futureOnly?: boolean, now?: number) => void
  save: (project: Project) => Promise<void>
}
type Layer = { pass: number; notes: Note[] }
export type LoopPattern = { layers: Layer[]; snap: boolean }
type State = LoopPattern & {
  open: boolean
  running: boolean
  armed: boolean
  autoStart: boolean
  metro: boolean
  bars: number
  canRestore: boolean
  synced: boolean
  scoreTempo?: number
}

export class DrumLoop {
  private state: State = {
    open: false,
    running: false,
    armed: false,
    autoStart: drumPreferences().autoStart,
    metro: false,
    snap: true,
    bars: 1,
    layers: [],
    canRestore: false,
    synced: false,
  }
  private listeners = new Set<() => void>()
  private bpm = drumPreferences().bpm
  get tempo() {
    return this.state.scoreTempo ?? this.bpm
  }
  take = 0
  private origin = 0
  private next = 0
  private clock?: number
  private currentPass?: number
  private firstReplay = new Map<string, number>()
  private cleared?: Layer[]
  private preview?: LoopPattern
  private schedule?: NoteSchedule
  private bins?: number[]
  constructor(private audio: LoopAudio) {}
  snapshot = () => this.state
  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }
  private update(patch: Partial<State>, added?: Note) {
    if (patch.layers || patch.snap !== undefined || patch.bars !== undefined) {
      this.bins = undefined
      if (added) this.schedule?.append(added)
      else this.schedule = undefined
    }
    this.state = { ...this.state, ...patch }
    this.listeners.forEach((listener) => listener())
  }
  private get length() {
    return this.state.bars * 4
  }
  private get sec() {
    return 60 / this.tempo
  }
  private absolute(time: number) {
    return Math.max(0, (time - this.origin) / this.sec)
  }
  get beat() {
    return this.clock !== undefined ? this.absolute(this.audio.time()) % this.length : 0
  }
  get recording() {
    return this.state.open && this.state.armed && !this.preview && !this.state.synced
  }
  private get score() {
    const { layers, snap } = this.preview ?? this.state
    return (this.schedule ??= new NoteSchedule(
      layers.flatMap((l) => l.notes),
      this.state.bars,
      snap ? 1 : 0,
    ))
  }
  get hasNotes() {
    return this.state.layers.length > 0
  }
  setTempo(bpm: number) {
    if (this.state.synced || this.state.scoreTempo !== undefined) return
    if (this.bpm === bpm || !Number.isInteger(bpm) || bpm < 40 || bpm > 240) return
    this.changeTempo(bpm)
    saveDrumPreferences({ ...drumPreferences(), bpm, autoStart: this.state.autoStart })
  }
  // The score controls the click while transcribing, without replacing the player's loop tempo.
  setScoreTempo(bpm?: number) {
    if (this.state.synced || bpm === this.state.scoreTempo) return
    if (bpm !== undefined && (!Number.isInteger(bpm) || bpm < 20 || bpm > 300)) return
    this.changeTempo(this.bpm, bpm)
  }
  private changeTempo(bpm: number, scoreTempo?: number) {
    const previous = this.tempo
    const now = this.audio.time()
    const beat = this.absolute(now)
    this.bpm = bpm
    this.update({ scoreTempo })
    if (this.clock !== undefined && previous !== this.tempo) {
      this.origin = now - beat * this.sec
      this.reschedule()
    }
  }
  setBars(bars: number) {
    if (!this.hasNotes && [1, 2, 4].includes(bars)) {
      this.cleared = undefined
      this.update({ bars, canRestore: false })
    }
  }
  toggle = () => {
    this.take++
    if (this.state.open) {
      this.stop()
      this.update({ open: false })
    } else {
      this.update({ open: true, armed: !this.hasNotes })
      this.startIfAuto()
    }
  }
  setAutoStart(autoStart: boolean) {
    if (this.state.synced || this.state.autoStart === autoStart) return
    this.update({ autoStart })
    saveDrumPreferences({ ...drumPreferences(), bpm: this.bpm, autoStart })
    if (!this.recording) return
    if (autoStart) this.startIfAuto()
    else this.pauseEmpty()
  }
  private startIfAuto() {
    if (this.state.autoStart && this.recording) this.start()
  }
  private pauseEmpty() {
    if (this.hasNotes || !this.state.running) return
    if (!this.state.metro) this.stopClock()
    this.update({ running: false })
  }
  toggleSnap = () => {
    this.update({ snap: !this.state.snap })
    this.reschedule()
  }
  toggleMetro = () => {
    if (!this.state.metro && !this.audio.ready()) return
    const metro = !this.state.metro
    this.update({ metro })
    if (this.state.running) this.reschedule(true)
    else if (metro) this.startClock(this.audio.time())
    else this.stopClock()
  }
  listen = () => {
    this.take++
    this.currentPass = undefined
    if (this.state.armed) this.update({ armed: false })
    this.pauseEmpty()
  }
  toggleArm = () => {
    if (!this.state.open) return
    if (this.state.armed) {
      this.listen()
      return
    }
    this.take++
    this.update({ armed: true })
    this.startIfAuto()
  }
  private start(at?: number) {
    if (this.state.running || !this.audio.ready()) return
    // A standalone click can guide the player while waiting. The first hit
    // starts its own bar, whereas automatic playback follows the running click.
    if (at !== undefined && this.clock !== undefined) this.stopClock()
    this.update({ running: true })
    if (this.clock === undefined) this.startClock(at ?? this.audio.time())
  }
  private startClock(at: number) {
    this.origin = at
    this.next = 0
    this.tick()
    this.clock = window.setInterval(this.tick, 20)
  }
  syncTake(start: number) {
    this.take++
    this.currentPass = undefined
    this.update({ synced: true })
    if (this.clock === undefined) return
    this.stopClock()
    this.firstReplay.clear()
    this.startClock(start)
  }
  cancelTake() {
    if (!this.state.synced) return
    this.update({ synced: false })
    if (this.clock === undefined) return
    this.stopClock()
    this.startClock(this.audio.time())
  }
  private stopClock() {
    if (this.clock === undefined) return
    window.clearInterval(this.clock)
    this.clock = undefined
    this.audio.silence()
  }
  togglePlay = () => {
    if (this.state.running) this.stop()
    else if (this.state.open) {
      if (!this.hasNotes) this.update({ armed: true })
      this.start()
    }
  }
  stop = () => {
    this.take++
    this.stopClock()
    this.currentPass = undefined
    this.firstReplay.clear()
    if (this.state.running || this.state.armed || this.state.metro || this.state.synced)
      this.update({ running: false, armed: false, metro: false, synced: false })
  }
  // Keep the recorded layers untouched while the editor auditions a draft or a single layer.
  previewEdit(pattern: LoopPattern) {
    if (!this.preview) {
      this.take++
      this.currentPass = undefined
    }
    this.preview = pattern
    this.schedule = this.bins = undefined
    this.reschedule(true)
  }
  audition(note: Note) {
    if (this.preview && !this.state.running && this.audio.ready()) this.audio.play(note, this.audio.time())
  }
  finishEdit(pattern?: LoopPattern) {
    if (!this.preview) return
    this.preview = undefined
    this.schedule = this.bins = undefined
    if (pattern) {
      const layers = pattern.layers.filter((layer) => layer.notes.length)
      if (!layers.length) {
        this.clear()
        return
      }
      const ids = new Set(layers.flatMap((layer) => layer.notes.map((n) => n.id)))
      for (const id of this.firstReplay.keys()) if (!ids.has(id)) this.firstReplay.delete(id)
      this.update({ layers, snap: pattern.snap })
    }
    this.reschedule(true)
  }
  private reschedule(futureOnly = false) {
    if (this.clock === undefined) return
    const now = this.audio.time()
    this.audio.silence(futureOnly, now)
    this.next = this.absolute(now)
    this.tick()
  }
  // Newly played hits are monitored live. Only the next pass should echo them.
  capture(midi: number, velocity: number, when: number, style?: string) {
    if (!this.recording) return
    if (!this.state.running) this.start(when)
    if (!this.state.running) return
    const beat = this.absolute(when)
    const note: Note = {
      id: uid(),
      track: 'drums',
      start: beat % this.length,
      midi,
      velocity,
      duration: 0.15,
      style,
    }
    const anchor = style?.startsWith('flam:') ? beat - Number(style.slice(5)) : beat
    const pass = Math.floor(((this.state.snap ? Math.round(anchor * 4) / 4 : anchor) + 1e-7) / this.length)
    const layers = this.state.layers.slice()
    const prior = this.currentPass === pass ? layers.pop() : undefined
    layers.push({ pass, notes: prior ? [...prior.notes, note] : [note] })
    this.currentPass = pass
    this.cleared = undefined
    this.firstReplay.set(note.id, beat + 0.25)
    this.update({ layers, canRestore: false }, note)
    // A scheduled roll hit may be cancelled on key-up before it sounds.
    return (now = this.audio.time()) => {
      if (now >= when) return
      this.firstReplay.delete(note.id)
      const layers = this.state.layers
        .map((l) => ({ ...l, notes: l.notes.filter((n) => n !== note) }))
        .filter((l) => l.notes.length)
      if (layers.length !== this.state.layers.length) this.currentPass = undefined
      this.update({ layers })
    }
  }
  undo = () => {
    this.take++
    this.currentPass = undefined
    if (this.cleared) {
      const layers = this.cleared
      this.cleared = undefined
      this.pauseEmpty()
      this.update({ layers, canRestore: false, armed: false })
      return
    }
    if (!this.hasNotes) return
    for (const n of this.state.layers.at(-1)!.notes) this.firstReplay.delete(n.id)
    this.update({ layers: this.state.layers.slice(0, -1) })
    if (!this.hasNotes) {
      this.stop()
      this.update({ armed: true })
      this.startIfAuto()
    } else this.reschedule()
  }
  clear = () => {
    if (!this.hasNotes) return
    this.stop()
    this.cleared = this.state.layers
    this.update({ layers: [], armed: true, canRestore: true })
    this.startIfAuto()
  }
  private tick = () => {
    if (!this.state.running && !this.state.metro) return
    const now = this.audio.time()
    const from = Math.max(this.next, this.absolute(now - 0.025))
    const to = this.absolute(now + 0.07)
    if (this.state.running)
      this.score.between(from, to, (note, beat) => {
        if (beat >= (this.firstReplay.get(note.id) ?? 0))
          this.audio.play(note, Math.max(now, this.origin + beat * this.sec))
      })
    if (this.state.metro)
      for (let beat = Math.ceil(from); beat < to; beat++)
        this.audio.click(Math.max(now, this.origin + beat * this.sec), beat % 4 === 0)
    this.next = to
  }
  active() {
    const time = this.audio.time()
    if (!this.state.open || !this.state.running || time < this.origin) return []
    return this.score.active('drums', this.absolute(time), this.firstReplay, 0.16)
  }
  steps() {
    if (this.bins) return this.bins
    const { layers, snap } = this.preview ?? this.state
    const bins = Array(this.length * 4).fill(0) as number[]
    for (const layer of layers)
      for (const n of layer.notes) {
        const i = stepOf(n, this.state.bars, snap)
        bins[i] = Math.max(bins[i], n.velocity)
      }
    return (this.bins = bins)
  }
  save = async () => {
    if (!this.hasNotes) return
    const name =
      '드럼 루프 · ' +
      new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    await this.audio.save({
      ...emptyProject(name),
      notes: this.state.layers.flatMap((layer) => layer.notes),
      bars: this.state.bars,
      bpm: this.bpm,
      quantize: this.state.snap ? 1 : 0,
    })
  }
}
