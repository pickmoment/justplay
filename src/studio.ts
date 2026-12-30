import { Engine, loadKeyboardBank } from './audio'
import { DrumLoop } from './drumLoop'
import { loadKeyboardSounds, saveKeyboardSounds, soundStyle, type KeyboardSounds } from './keyboardSounds'
import { loadDrumVolumes, saveDrumVolumes, type DrumVolumes } from './drums'
import { LiveTake, maxTakeBars } from './liveTake'
import { loadGuitarSettings } from './guitar'
import { playback, type Lesson, type TextCue } from './pianoLesson'
import { type Project, type Note, type Track, type StrikeTiming, type Release, audible } from './types'
import { NoteSchedule } from './noteSchedule'
import { clamp, uid, demoProject, emptyProject } from './project'
import { saveProject, saveCurrent, getCurrent, getProject } from './projectStore'

type State = {
  keyboard: KeyboardSounds
  inStudio: boolean
  project: Project
  playing: boolean
  recording: boolean
  take?: LiveTake
  review?: { project: Project; saved: Promise<boolean> }
  loop: boolean
  metro: boolean
  volume: number
  canUndo: boolean
  canRedo: boolean
  save: 'saved' | 'pending' | 'error'
  practice: Track | null
}
type Pending = {
  lift?: () => void
  release: (time: number) => void
  note?: Note
  when: number
  check?: () => void
  cancelLoop?: (time: number) => void
  endLive?: (time: number) => void
}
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
  private stopBeat = Infinity
  private clock = 0
  private takeClock = 0
  private stopExample?: () => void
  private timer = 0
  private lastSaved = Promise.resolve()
  private firstInTake = true
  private played = new Map<string, number>()
  private schedule?: NoteSchedule
  private hits = new Map<string, number>()
  result = { correct: 0, total: 0, feedback: '' }
  notify = (message: string) => {
    console.info(message)
  }
  constructor() {
    this.s = {
      keyboard: loadKeyboardSounds(),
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
  readonly drumMix = {
    levels: loadDrumVolumes(),
    set: (levels: DrumVolumes) => {
      this.drumMix.levels = levels
      this.engine?.setDrumVolumes(levels)
      saveDrumVolumes(levels)
    },
    preview: (midi: number) => {
      // Audition directly so a mixer check never enters an armed loop or take.
      if (this.ready()) this.engine!.play('drums', midi, 0.8, this.audioTime())
    },
  }
  readonly drumLoop = new DrumLoop({
    ready: () => this.ready(),
    time: this.audioTime,
    play: (n, at) => this.engine!.play('drums', n.midi, n.velocity, at, undefined, n.style, true),
    click: (at, accent) => this.engine!.click(at, accent, true),
    silence: (futureOnly, now) => this.engine?.stopLoop(futureOnly, now),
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
    if (this.s.inStudio || this.s.take || this.s.review) return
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
  private get score() {
    return (this.schedule ??= new NoteSchedule(this.p.notes, this.p.bars, this.p.quantize))
  }
  private get absolute() {
    return this.s.playing && this.ctx
      ? Math.max(0, (this.ctx.currentTime - this.origin) / this.sec)
      : this.offset
  }
  get beat() {
    return this.absolute % this.length
  }
  backingBeat = () => {
    if (this.s.take) return this.s.take.beat(this.audioTime())
    if (this.s.playing) return this.beat
    const { running, metro } = this.drumLoop.snapshot()
    return running || metro ? this.drumLoop.beat : undefined
  }
  private ready() {
    try {
      if (!this.ctx) {
        this.ctx = new AudioContext({ latencyHint: 'interactive' })
        this.engine = new Engine(this.ctx, this.drumMix.levels)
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
  pianoInput?: (midi: number) => void
  transcriptionInput?: (midi: number) => () => void
  setKeyboard = (keyboard: KeyboardSounds) => {
    this.releaseAll()
    saveKeyboardSounds(keyboard)
    this.update({ keyboard })
  }
  previewKeyboard(program: number, failed: () => void) {
    if (!this.ready()) return () => {}
    let cancelled = false
    const releases: (() => void)[] = []
    // Audition outside perform() so a preview never enters a take or advances a lesson.
    void loadKeyboardBank(program)
      .then(() => {
        if (cancelled) return
        const start = this.audioTime()
        for (const [i, midi] of [60, 64, 67].entries()) {
          const off = this.engine!.play('piano', midi, 0.72, start + 0.16 * i, 0.55, soundStyle(program))
          // Let the chord ring normally unless the user dismisses or replaces the preview.
          releases.push(() => off(undefined, 'cancel'))
        }
      })
      .catch(() => {
        if (!cancelled) failed()
      })
    return () => {
      cancelled = true
      releases.forEach((off) => off())
    }
  }
  startTake(track: Track) {
    if (this.s.inStudio || this.s.take || this.s.review || !this.ready()) return
    this.stopExample?.()
    this.releaseAll()
    const { running, metro } = this.drumLoop.snapshot()
    const bpm = track === 'guitar' && !running && !metro ? loadGuitarSettings().bpm : this.drumLoop.tempo
    const take = new LiveTake(bpm, this.audioTime() + 0.06, (at, accent) => this.engine!.click(at, accent))
    this.drumLoop.syncTake(take.start)
    this.update({ take })
    this.takeClock = window.setInterval(() => {
      if (take.beat(this.audioTime()) >= maxTakeBars * 4) this.finishTake()
    }, 30)
  }
  finishTake = () => {
    const take = this.s.take
    if (!take) return
    window.clearInterval(this.takeClock)
    const now = this.audioTime()
    this.releaseAll()
    this.engine?.stop()
    const project = take.project(now)
    if (!project) {
      this.drumLoop.cancelTake()
      this.update({ take: undefined })
      this.notify(now < take.start ? '녹음 준비를 취소했습니다.' : '녹음된 음이 없습니다.')
      return
    }
    this.drumLoop.stop()
    // Write a new library entry without replacing the open room or its undo history.
    const saved = saveProject(project).then(
      () => true,
      () => false,
    )
    this.update({ take: undefined, review: { project, saved } })
  }
  closeReview = () => {
    this.stopExample?.()
    this.releaseAll()
    this.update({ review: undefined })
  }
  listenOnce(song: Lesson, show: (notes: number[] | null, cue?: TextCue) => void) {
    if (this.s.inStudio || this.s.take || !this.ready()) return
    this.stopExample?.()
    this.drumLoop.stop()
    this.releaseAll()
    const engine = this.engine!
    const start = this.audioTime() + 0.04
    const pianoStyle = soundStyle(this.s.keyboard.main)
    const frame = playback(song, (n) => {
      const at = start + n.start
      const now = this.audioTime()
      const remaining = n.duration - Math.max(0, now - at)
      const style = n.track === 'piano' ? (pianoStyle ?? n.style) : n.style
      if (remaining > 0) engine.play(n.track, n.midi, n.velocity, Math.max(at, now), remaining, style)
    })
    let previous = ''
    const cues = song.cues ?? []
    let index = 0
    let previousCue: TextCue | undefined
    const tick = () => {
      const time = this.audioTime() - start
      const active = frame(time)
      // Adjacent notes can have identical pitches. Rests and ties also have their own text.
      while (index < cues.length && cues[index].end <= time) index++
      const cue = cues[index]?.start <= time ? cues[index] : undefined
      if (!active) {
        window.clearInterval(timer)
        this.stopExample = undefined
        show(null)
      } else if (cue !== previousCue || active.join() !== previous) {
        previous = active.join()
        previousCue = cue
        show(active, cue)
      }
    }
    const timer = window.setInterval(tick, 20)
    show([])
    const stop = () => {
      if (this.stopExample !== stop) return
      this.stopExample = undefined
      window.clearInterval(timer)
      engine.stop()
      show(null)
    }
    this.stopExample = stop
    tick()
    return stop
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
    const changed =
      project.notes !== this.p.notes || project.bars !== this.p.bars || project.quantize !== this.p.quantize
    if (changed) this.schedule = undefined
    this.commit(project, remember, changed)
  }
  private commit(project: Project, remember: boolean, requeue = false) {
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
    else if (requeue) this.reschedule()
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
  toggleMetro = () => {
    this.update({ metro: !this.s.metro })
    this.reschedule()
  }
  toggleLoop = () => {
    this.update({ loop: !this.s.loop })
    // Finish the current pass even when repeat is disabled after several wraps.
    this.stopBeat = this.s.loop ? Infinity : (Math.floor(this.absolute / this.length) + 1) * this.length
    this.reschedule()
  }
  private reschedule() {
    if (!this.s.playing) return
    const now = this.audioTime()
    this.engine!.cancelSequence(now)
    this.next = Math.max(0, (now - this.origin) / this.sec)
    this.tick()
  }
  practice = (track: Track | null) => {
    if (this.s.recording) this.endTake()
    this.hits.clear()
    this.result = { correct: 0, total: 0, feedback: '' }
    this.update({ practice: track })
    if (this.s.playing) this.seek(this.beat)
  }
  private checkHit(track: Track, midi: number, when: number) {
    if (this.s.practice !== track || !this.s.playing) return
    let closest = 0.18,
      match: Note | undefined,
      onset = 0
    const now = (when - this.origin) / this.sec
    const radius = closest / this.sec
    this.score.between(
      now - radius,
      now + radius,
      (n, at) => {
        if (n.track !== track || n.midi !== midi) return
        const error = Math.abs(at - now) * this.sec
        if (error > closest || this.hits.get(n.id) === at) return
        closest = error
        match = n
        onset = at
      },
      true,
    )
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
    if (this.s.practice) {
      for (const h of this.pending) {
        if (!h.check || now < h.when) continue
        h.check()
        h.check = undefined
      }
    }
    const from = Math.max(this.next, (now - this.origin - 0.028) / this.sec)
    const to = (now + 0.085 - this.origin) / this.sec
    if ((now - this.origin) / this.sec >= this.stopBeat) {
      this.stop()
      return
    }
    const limit = Math.min(to, this.stopBeat)
    const engine = this.engine
    this.score.between(from, limit, (n, a) => {
      if (n.track === this.s.practice || a < (this.played.get(n.id) ?? 0)) return
      engine.play(
        n.track,
        n.midi,
        n.velocity,
        Math.max(now, this.origin + a * this.sec),
        n.duration * this.sec,
        n.style,
      )
    })
    if (this.s.metro)
      for (let i = Math.ceil(from); i < limit; i++)
        this.engine.click(Math.max(now, this.origin + i * this.sec), i % 4 === 0)
    this.next = to
  }
  active(track: Track) {
    if (!this.s.playing || !audible(this.p.mixer, track) || this.s.practice === track) return []
    return this.score.active(track, this.absolute, this.played)
  }
  private resetClock() {
    this.next = this.offset
    this.stopBeat = this.s.loop ? Infinity : this.length
    this.origin = this.audioTime() - this.offset * this.sec
  }
  seek = (beat: number) => {
    this.releaseAll()
    this.engine?.stop()
    this.played.clear()
    this.hits.clear()
    this.offset = clamp(beat, 0, this.length - 0.01)
    this.resetClock()
    this.tick()
    this.update({})
  }
  play = () => {
    if (!this.s.inStudio || !this.ready() || this.s.playing) return
    this.resetClock()
    this.update({ playing: true })
    this.tick()
    this.clock = window.setInterval(this.tick, 22)
  }
  pause = () => {
    this.finishTake()
    this.stopExample?.()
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
    h.lift?.()
    // One timestamp decides both whether the voice sounded and what gets recorded.
    const now = this.audioTime()
    if (h.check && now >= h.when) h.check()
    h.cancelLoop?.(now)
    h.endLive?.(now)
    h.release(now)
    const note = h.note
    if (note && this.ctx) {
      if (now < h.when) {
        this.schedule?.finish(note)
        this.commit({ ...this.p, notes: this.p.notes.filter((n) => n.id !== note.id) }, false)
        this.played.delete(note.id)
        return
      }
      if (note.track === 'drums') return
      const duration = clamp((now - h.when) / this.sec, 0.06, this.length)
      const finished = { ...note, duration }
      this.schedule?.finish(note, finished)
      this.commit({ ...this.p, notes: this.p.notes.map((n) => (n.id === note.id ? finished : n)) }, false)
    }
  }
  releaseAll = () => {
    window.dispatchEvent(new Event('justplay:release'))
    for (const h of this.pending) this.finish(h)
  }
  perform = (track: Track, midi: number, velocity: number, style?: string, timing?: StrikeTiming): Release => {
    if (!this.ready()) return () => {}
    const direct = !this.s.inStudio && track === 'piano' && !timing?.accompaniment
    if (direct) this.pianoInput?.(midi)
    if (!audible(this.mixer, track))
      this.notify('이 트랙의 소리가 꺼져 있습니다. 음소거 또는 솔로를 확인하세요.')
    if (this.s.recording && !this.s.playing) this.play()
    const now = this.ctx!.currentTime
    // Share a Web Audio timestamp so JS timer jitter cannot move the notes.
    const when = timing ? (timing.group.start ??= now) + timing.offset : now
    const h: Pending = { release: this.engine!.play(track, midi, velocity, when, undefined, style), when }
    if (direct) h.lift = this.transcriptionInput?.(midi)
    this.pending.add(h)
    if (this.s.take) h.endLive = this.s.take.capture(track, midi, velocity, when, style)
    else if (track === 'drums' && !this.s.inStudio)
      h.cancelLoop = this.drumLoop.capture(midi, velocity, when, style)
    if (this.s.practice === track && this.s.playing) {
      // A queued stroke may be cancelled before its audio frame. Score it
      // once on the next transport tick or on release, using its original time.
      if (when > now) h.check = () => this.checkHit(track, midi, when)
      else this.checkHit(track, midi, when)
    }
    if (this.s.recording) {
      const beat = Math.max(0, (when - this.origin) / this.sec)
      const n: Note = { id: uid(), track, midi, velocity, start: beat % this.length, duration: 0.15, style }
      h.note = n
      this.played.set(n.id, beat + 0.4)
      this.schedule?.append(n)
      this.commit({ ...this.p, notes: [...this.p.notes, n] }, this.firstInTake)
      this.firstInTake = false
    }
    const release: Release = () => this.finish(h)
    if (h.lift)
      release.lift = () => {
        h.lift?.()
        h.lift = undefined
      }
    return release
  }
}
