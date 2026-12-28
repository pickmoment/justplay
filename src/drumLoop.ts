import { emptyProject, uid } from './project'
import { drumPreferences, saveDrumPreferences } from './drums'
import { position, type Note, type Project } from './types'

type LoopAudio = {
  ready: () => boolean
  time: () => number
  play: (note: Note, when: number) => void
  click: (when: number, accent: boolean) => void
  silence: () => void
  save: (project: Project) => Promise<void>
}
type Layer = { pass: number; notes: Note[] }
type State = {
  open: boolean
  running: boolean
  armed: boolean
  metro: boolean
  snap: boolean
  bars: number
  layers: Layer[]
  canRestore: boolean
}

export class DrumLoop {
  private state: State = {
    open: false,
    running: false,
    armed: false,
    metro: false,
    snap: true,
    bars: 1,
    layers: [],
    canRestore: false,
  }
  private listeners = new Set<() => void>()
  private bpm = drumPreferences().bpm
  get tempo() {
    return this.bpm
  }
  take = 0
  private origin = 0
  private next = 0
  private clock?: number
  private currentPass?: number
  private firstReplay = new Map<string, number>()
  private cleared?: Layer[]
  constructor(private audio: LoopAudio) {}
  snapshot = () => this.state
  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }
  private update(patch: Partial<State>) {
    this.state = { ...this.state, ...patch }
    this.listeners.forEach((listener) => listener())
  }
  private get length() {
    return this.state.bars * 4
  }
  private get sec() {
    return 60 / this.bpm
  }
  private absolute(time: number) {
    return Math.max(0, (time - this.origin) / this.sec)
  }
  get beat() {
    return this.clock !== undefined ? this.absolute(this.audio.time()) % this.length : 0
  }
  get recording() {
    return this.state.open && this.state.armed
  }
  private get notes() {
    return this.state.layers.flatMap((l) => l.notes)
  }
  get hasNotes() {
    return this.state.layers.length > 0
  }
  setTempo(bpm: number) {
    if (this.bpm === bpm || !Number.isInteger(bpm) || bpm < 40 || bpm > 240) return
    const beat = this.absolute(this.audio.time())
    this.bpm = bpm
    saveDrumPreferences({ ...drumPreferences(), bpm })
    if (this.clock !== undefined) {
      this.origin = this.audio.time() - beat * this.sec
      this.reschedule()
    }
    this.update({})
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
    } else this.update({ open: true, armed: !this.hasNotes, running: this.state.metro && !this.hasNotes })
  }
  toggleSnap = () => {
    this.update({ snap: !this.state.snap })
    this.reschedule()
  }
  toggleMetro = () => {
    if (!this.state.metro && !this.audio.ready()) return
    const metro = !this.state.metro
    this.update({ metro })
    if (metro && !this.state.running) {
      if (this.recording) this.start()
      else this.startClock(this.audio.time())
    } else if (!metro && !this.state.running) this.stopClock()
  }
  listen = () => {
    this.take++
    this.currentPass = undefined
    if (this.state.armed) this.update({ armed: false })
  }
  toggleArm = () => {
    if (!this.state.open) return
    if (this.state.armed) {
      this.listen()
      return
    }
    this.take++
    this.update({ armed: true })
    if ((this.hasNotes || this.state.metro) && !this.state.running) this.start()
  }
  private start(at?: number) {
    if (this.state.running || !this.audio.ready()) return
    this.update({ running: true })
    if (this.clock === undefined) this.startClock(at ?? this.audio.time())
  }
  private startClock(at: number) {
    this.origin = at
    this.next = 0
    this.tick()
    this.clock = window.setInterval(this.tick, 20)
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
    if (this.state.running || this.state.armed || this.state.metro)
      this.update({ running: false, armed: false, metro: false })
  }
  private reschedule() {
    if (this.clock === undefined) return
    this.audio.silence()
    this.next = this.absolute(this.audio.time())
    this.tick()
  }
  private startBeat(note: Note) {
    return position(note, { bars: this.state.bars, quantize: this.state.snap ? 1 : 0 })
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
    this.update({ layers, canRestore: false })
    // A scheduled roll hit may be cancelled on key-up before it sounds.
    return () => {
      if (this.audio.time() >= when) return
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
      this.update({ layers, canRestore: false, armed: false })
      return
    }
    if (!this.hasNotes) return
    for (const n of this.state.layers.at(-1)!.notes) this.firstReplay.delete(n.id)
    this.update({ layers: this.state.layers.slice(0, -1) })
    if (!this.hasNotes) {
      this.stop()
      this.update({ armed: true })
    } else this.reschedule()
  }
  clear = () => {
    if (!this.hasNotes) return
    this.stop()
    this.cleared = this.state.layers
    this.update({ layers: [], armed: true, canRestore: true })
  }
  private tick = () => {
    if (!this.state.running && !this.state.metro) return
    const now = this.audio.time()
    const from = Math.max(this.next, this.absolute(now - 0.025))
    const to = this.absolute(now + 0.07)
    const queue: { note: Note; beat: number }[] = []
    if (this.state.running)
      for (const note of this.notes) {
        const pos = this.startBeat(note)
        const beat = pos + this.length * Math.max(0, Math.ceil((from - pos) / this.length))
        if (beat < to && beat >= (this.firstReplay.get(note.id) ?? 0)) queue.push({ note, beat })
      }
    for (const { note, beat } of queue.sort((a, b) => a.beat - b.beat))
      this.audio.play(note, Math.max(now, this.origin + beat * this.sec))
    if (this.state.metro)
      for (let beat = Math.ceil(from); beat < to; beat++)
        this.audio.click(Math.max(now, this.origin + beat * this.sec), beat % 4 === 0)
    this.next = to
  }
  active() {
    if (!this.state.open || !this.state.running) return []
    const now = this.absolute(this.audio.time())
    return this.notes
      .filter((n) => {
        const elapsed = now - this.startBeat(n)
        return now >= (this.firstReplay.get(n.id) ?? 0) && elapsed >= 0 && elapsed % this.length < 0.16
      })
      .map((n) => n.midi)
  }
  steps() {
    const bins = Array(this.length * 4).fill(0) as number[]
    for (const n of this.notes) {
      const i = Math.round(this.startBeat(n) * 4) % bins.length
      bins[i] = Math.max(bins[i], n.velocity)
    }
    return bins
  }
  save = async () => {
    if (!this.hasNotes) return
    const name =
      '드럼 루프 · ' +
      new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    await this.audio.save({
      ...emptyProject(name),
      notes: this.notes,
      bars: this.state.bars,
      bpm: this.bpm,
      quantize: this.state.snap ? 1 : 0,
    })
  }
}
