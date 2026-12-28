import { Engine } from './audio'
import { DrumLoop } from './drumLoop'
import { type Project, type Note, type Track, type StrikeTiming, position, audible } from './types'
import { clamp, uid, demoProject, emptyProject } from './project'
import { saveProject, saveCurrent, getCurrent, getProject } from './files'

type State = {
  inStudio: boolean
  project: Project
  playing: boolean
  recording: boolean
  loop: boolean
  metro: boolean
  volume: number
  canUndo: boolean
  canRedo: boolean
  save: 'saved' | 'pending' | 'error'
  practice: Track | null
}
type Pending = { release: () => void; note?: Note; when: number; check?: number; cancelLoop?: () => void }
export class Studio {
  private readonly live = emptyProject()
  private loaded = false
  private s: State
  private listeners = new Set<() => void>()
  private past: Project[] = []
  private future: Project[] = []
  private ctx?: AudioContext
  private engine?: Engine
  private pending = new Set<Pending>()
  private origin = 0
  private offset = 0
  private next = 0
  private clock = 0
  private timer = 0
  private lastSaved = Promise.resolve()
  private firstInTake = true
  private played = new Map<string, number>()
  private hits = new Map<string, number>()
  result = { correct: 0, total: 0, feedback: '' }
  notify = (message: string) => {
    console.info(message)
  }
  constructor() {
    this.s = {
      inStudio: false,
      project: this.live,
      playing: false,
      recording: false,
      loop: true,
      metro: false,
      volume: 0.85,
      canUndo: false,
      canRedo: false,
      save: 'saved',
      practice: null,
    }
  }
  snapshot = () => this.s
  audioTime = () => this.ctx?.currentTime ?? 0
  readonly drumLoop = new DrumLoop({
    ready: () => this.ready(),
    time: this.audioTime,
    play: (n, at) => this.engine!.play('drums', n.midi, n.velocity, at, undefined, n.style, true),
    click: (at, accent) => this.engine!.click(at, accent, true),
    silence: () => this.engine?.stopLoop(),
    save: async (project) => {
      try {
        await saveProject(project)
        this.notify('녹음실의 내 프로젝트에 새 곡으로 저장했습니다.')
      } catch {
        this.notify('루프를 저장하지 못했어요. 브라우저의 저장 공간을 확인해 주세요.')
      }
    },
  })
  subscribe = (cb: () => void) => {
    this.listeners.add(cb)
    return () => {
      this.listeners.delete(cb)
    }
  }
  private update(patch: Partial<State>) {
    this.s = { ...this.s, ...patch, canUndo: this.past.length > 0, canRedo: this.future.length > 0 }
    this.listeners.forEach((cb) => cb())
  }
  private get p() {
    return this.s.project
  }
  // Project mute, solo and fader settings belong to the recording room only.
  private get mixer() {
    return this.s.inStudio ? this.p.mixer : this.live.mixer
  }
  async enterStudio() {
    if (this.s.inStudio) return
    this.drumLoop.stop()
    if (!this.loaded) {
      const id = getCurrent()
      const project = id ? await getProject(id) : undefined
      this.loaded = true
      if (project) this.update({ project })
      else this.change(demoProject(), false)
    }
    this.releaseAll()
    this.update({ inStudio: true })
    this.engine?.setMixer(this.mixer)
  }
  leaveStudio() {
    this.stop()
    this.update({ inStudio: false, practice: null })
    this.engine?.setMixer(this.mixer)
    void this.flush()
  }
  private get sec() {
    return 60 / this.p.bpm
  }
  private get length() {
    return 4 * this.p.bars
  }
  private get absolute() {
    return this.s.playing && this.ctx
      ? Math.max(0, (this.ctx.currentTime - this.origin) / this.sec)
      : this.offset
  }
  get beat() {
    return this.absolute % this.length
  }
  private ready() {
    try {
      if (!this.ctx) {
        this.ctx = new AudioContext({ latencyHint: 'interactive' })
        this.engine = new Engine(this.ctx)
        this.engine.setMaster(this.s.volume)
        this.engine.setMixer(this.mixer)
        this.engine.load().catch(() => this.notify('일부 음원을 불러오지 못해 대체 음색으로 연주합니다.'))
      }
      if (this.ctx.state !== 'running')
        void this.ctx.resume().catch(() => this.notify('오디오를 시작하려면 화면을 눌러 주세요.'))
      return true
    } catch {
      this.notify('이 브라우저에서 오디오를 시작할 수 없습니다.')
      return false
    }
  }
  warm = () => {
    this.ready()
  }
  flush = () => {
    window.clearTimeout(this.timer)
    const p = this.p
    if (this.s.save === 'saved') return this.lastSaved
    this.lastSaved = this.lastSaved
      .then(async () => {
        await saveProject(p)
        saveCurrent(p.id)
        if (this.p === p) this.update({ save: 'saved' })
      })
      .catch(() => {
        this.update({ save: 'error' })
        this.notify('기기에 저장하지 못했습니다. 프로젝트 파일을 내보내세요.')
      })
    return this.lastSaved
  }
  change = (project: Project, remember = true) => {
    if (remember) {
      this.past.push(this.p)
      if (this.past.length > 60) this.past.shift()
      this.future = []
    }
    const rebase = this.s.playing && (this.p.bpm !== project.bpm || this.p.bars !== project.bars)
    const beat = this.beat
    if (this.s.inStudio && project.mixer !== this.p.mixer) this.engine?.setMixer(project.mixer)
    this.update({ project: { ...project, updated: Date.now() }, save: 'pending' })
    if (rebase || this.offset >= this.length) this.seek(beat % this.length)
    window.clearTimeout(this.timer)
    this.timer = window.setTimeout(this.flush, 320)
  }
  open = async (project: Project) => {
    this.stop()
    this.practice(null)
    await this.flush()
    this.past = []
    this.future = []
    this.change(project, false)
    await this.flush()
  }
  history = (redo = false) => {
    if (!this.s.inStudio) return
    this.endTake()
    const item = (redo ? this.future : this.past).pop()
    if (item) {
      ;(redo ? this.past : this.future).push(this.p)
      this.change(item, false)
    }
  }
  setMaster = (volume: number) => {
    this.engine?.setMaster(volume)
    this.update({ volume })
  }
  toggleMetro = () => this.update({ metro: !this.s.metro })
  toggleLoop = () => this.update({ loop: !this.s.loop })
  practice = (track: Track | null) => {
    if (this.s.recording) this.endTake()
    this.hits.clear()
    this.result = { correct: 0, total: 0, feedback: '' }
    this.update({ practice: track })
    if (this.s.playing) this.seek(this.beat)
  }
  private checkHit(track: Track, midi: number, offset = 0) {
    if (this.s.practice !== track || !this.s.playing) return
    let closest = 0.18,
      match: Note | undefined,
      onset = 0
    const now = this.absolute + offset
    for (const n of this.p.notes) {
      if (n.track !== track || n.midi !== midi) continue
      const start = position(n, this.p)
      const at = start + Math.round((now - start) / this.length) * this.length
      const error = Math.abs(at - now) * this.sec
      if (at < 0 || error > closest || this.hits.get(n.id) === at) continue
      closest = error
      match = n
      onset = at
    }
    this.result.total++
    if (match) {
      this.hits.set(match.id, onset)
      this.result.correct++
      this.result.feedback = closest < 0.065 ? '정확해요' : onset > now ? '조금 빨라요' : '조금 늦어요'
    } else this.result.feedback = '음과 박자를 확인하세요'
  }
  private tick = () => {
    if (!this.ctx || !this.engine || !this.s.playing) return
    const now = this.ctx.currentTime
    const from = Math.max(this.next, (now - this.origin - 0.028) / this.sec)
    const to = (now + 0.085 - this.origin) / this.sec
    const len = this.length
    if (!this.s.loop && this.absolute >= len) {
      this.stop()
      return
    }
    const limit = this.s.loop ? to : Math.min(to, len)
    const queue: { a: number; n: Note }[] = []
    for (const n of this.p.notes) {
      if (n.track === this.s.practice) continue
      const pos = position(n, this.p)
      const a = pos + len * Math.max(0, Math.ceil((from - pos) / len))
      if (a < limit && a >= (this.played.get(n.id) ?? 0)) queue.push({ a, n })
    }
    queue.sort((x, y) => x.a - y.a)
    for (const { a, n } of queue)
      this.engine.play(
        n.track,
        n.midi,
        n.velocity,
        Math.max(now, this.origin + a * this.sec),
        n.duration * this.sec,
        n.style,
      )
    if (this.s.metro)
      for (let i = Math.ceil(from); i < limit; i++)
        this.engine.click(Math.max(now, this.origin + i * this.sec), i % 4 === 0)
    this.next = to
  }
  active(track: Track) {
    if (!this.s.playing || !audible(this.p.mixer, track) || this.s.practice === track) return []
    const when = this.absolute
    const keys: number[] = []
    for (const n of this.p.notes) {
      if (n.track !== track || when < (this.played.get(n.id) ?? 0)) continue
      const elapsed = when - position(n, this.p)
      if (elapsed >= 0 && elapsed % this.length < (track === 'drums' ? 0.19 : n.duration)) keys.push(n.midi)
    }
    return keys
  }
  seek = (beat: number) => {
    this.releaseAll()
    this.engine?.stop()
    this.played.clear()
    this.hits.clear()
    this.offset = clamp(beat, 0, this.length - 0.01)
    this.next = this.offset
    if (this.ctx) this.origin = this.ctx.currentTime - this.offset * this.sec
    this.tick()
    this.update({})
  }
  play = () => {
    if (!this.s.inStudio || !this.ready() || this.s.playing) return
    this.origin = this.ctx!.currentTime - this.offset * this.sec
    this.next = this.offset
    this.update({ playing: true })
    this.tick()
    this.clock = window.setInterval(this.tick, 22)
  }
  pause = () => {
    this.drumLoop.stop()
    this.endTake()
    this.offset = this.beat
    this.engine?.stop()
    window.clearInterval(this.clock)
    this.played.clear()
    this.update({ playing: false })
  }
  stop = () => {
    this.pause()
    this.offset = 0
    this.hits.clear()
    this.update({})
  }
  togglePlay = () => (this.s.playing ? this.pause() : this.play())
  private endTake() {
    this.releaseAll()
    if (this.s.recording) this.update({ recording: false })
  }
  record = () => {
    if (!this.s.inStudio) return
    if (this.s.recording) {
      this.endTake()
      return
    }
    if (!this.ready()) return
    if (this.s.practice) this.practice(null)
    this.firstInTake = true
    this.update({ recording: true })
  }
  private finish = (h: Pending) => {
    if (!this.pending.delete(h)) return
    clearTimeout(h.check)
    h.cancelLoop?.()
    h.release()
    if (h.note && this.ctx) {
      if (this.ctx.currentTime < h.when) {
        this.change({ ...this.p, notes: this.p.notes.filter((n) => n.id !== h.note!.id) }, false)
        this.played.delete(h.note.id)
        return
      }
      const d =
        h.note.track === 'drums' ? 0.15 : clamp((this.ctx.currentTime - h.when) / this.sec, 0.06, this.length)
      this.change(
        { ...this.p, notes: this.p.notes.map((n) => (n.id === h.note!.id ? { ...n, duration: d } : n)) },
        false,
      )
    }
  }
  releaseAll = () => {
    window.dispatchEvent(new Event('justplay:release'))
    for (const h of this.pending) this.finish(h)
  }
  perform = (track: Track, midi: number, velocity: number, style?: string, timing?: StrikeTiming) => {
    if (!this.ready()) return () => {}
    if (!audible(this.mixer, track))
      this.notify('이 트랙의 소리가 꺼져 있습니다. 음소거 또는 솔로를 확인하세요.')
    if (this.s.recording && !this.s.playing) this.play()
    const now = this.ctx!.currentTime
    // Share a Web Audio timestamp so JS timer jitter cannot move the notes.
    const when = timing ? (timing.group.start ??= now) + timing.offset : now
    const h: Pending = { release: this.engine!.play(track, midi, velocity, when, undefined, style), when }
    this.pending.add(h)
    if (track === 'drums' && !this.s.inStudio) h.cancelLoop = this.drumLoop.capture(midi, velocity, when, style)
    if (this.s.practice === track && this.s.playing) {
      const check = () => this.checkHit(track, midi, (when - this.ctx!.currentTime) / this.sec)
      if (when > now) h.check = window.setTimeout(check, (when - now) * 1000)
      else check()
    }
    if (this.s.recording) {
      const beat = Math.max(0, (when - this.origin) / this.sec)
      const n: Note = { id: uid(), track, midi, velocity, start: beat % this.length, duration: 0.15, style }
      h.note = n
      this.played.set(n.id, beat + 0.4)
      this.change({ ...this.p, notes: [...this.p.notes, n] }, this.firstInTake)
      this.firstInTake = false
    }
    return () => this.finish(h)
  }
}
