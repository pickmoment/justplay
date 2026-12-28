import { createRoot } from 'react-dom/client'
import { Activity, memo, useState, useRef, useEffect, useSyncExternalStore, useCallback } from 'react'
import {
  CircleHelp,
  Download,
  FolderOpen,
  Plus,
  Pencil,
  Check,
  HardDrive,
  Maximize2,
  Minimize2,
  ArrowLeft,
  PanelsTopLeft,
} from 'lucide-react'
import '@fontsource-variable/pretendard'
import './style.css'
import { Studio } from './studio'
import { labels } from './project'
import { preloadSamples } from './audio'
import { soundStyle } from './keyboardSounds'
import { tracks, type Track, type Note } from './types'
import Instruments from './Instruments'
import { MasterVolume, Timeline, Transport, tint, marks } from './Timeline'
import type { Panel } from './Dialogs'
import { deferredDialog } from './deferredDialog'
import { Practice } from './Practice'
import { Controller } from './controller'
import { LoopBacking, FreeMetro } from './LoopStrip'
import { RecordButton } from './RecordButton'
import './play.css'
import './piano.css'
import './lesson.css'
import './guitar.css'
import './drums.css'
import './loop.css'
import './take.css'

const Dialog = deferredDialog(() => import('./Dialogs').then((m) => m.Dialog))
const TakeEditor = deferredDialog(() => import('./TakeEditor').then((m) => m.TakeEditor))

interface InstallPrompt extends Event {
  prompt: () => Promise<unknown>
}
let installEvent: InstallPrompt | undefined
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault()
  installEvent = e as InstallPrompt
  window.dispatchEvent(new Event('can-install'))
})
const noMidi: number[] = []
const Keyboard = memo(function Keyboard({
  studio,
  track,
  disabled,
  midi,
  free,
}: {
  studio: Studio
  track: Track
  disabled: boolean
  midi: number[]
  free: boolean
}) {
  const [active, set] = useState<number[]>([])
  const drumRunning = useSyncExternalStore(
    studio.drumLoop.subscribe,
    () => track === 'drums' && free && studio.drumLoop.snapshot().running,
  )
  const playing = useSyncExternalStore(studio.subscribe, () => studio.snapshot().playing)
  const take = useSyncExternalStore(studio.subscribe, () => studio.snapshot().take)
  const bpm = useSyncExternalStore(studio.subscribe, () => studio.snapshot().project.bpm)
  useSyncExternalStore(studio.subscribe, () => track === 'piano' && studio.snapshot().keyboard)
  const running = playing || drumRunning
  const backingBpm = useSyncExternalStore(studio.drumLoop.subscribe, () =>
    free && (studio.drumLoop.snapshot().running || studio.drumLoop.snapshot().metro)
      ? studio.drumLoop.tempo
      : undefined,
  )
  const pianoTempo = useSyncExternalStore(studio.drumLoop.subscribe, () =>
    free && track === 'piano' ? studio.drumLoop.tempo : undefined,
  )
  useEffect(() => {
    if (!running) {
      set([])
      return
    }
    let last: string | undefined,
      frame = 0
    function paint() {
      const notes = drumRunning ? studio.drumLoop.active() : studio.active(track)
      const sig = notes.join()
      if (last !== sig) {
        set(notes)
        last = sig
      }
      frame = requestAnimationFrame(paint)
    }
    paint()
    return () => cancelAnimationFrame(frame)
  }, [studio, track, running, drumRunning])
  return (
    <Instruments
      track={track}
      pianoStudio={track === 'piano' ? studio : undefined}
      drumLoop={free && (track === 'drums' || track === 'piano') ? studio.drumLoop : undefined}
      drumMix={studio.drumMix}
      backingBpm={track === 'guitar' ? (take?.bpm ?? backingBpm) : backingBpm}
      backingBeat={studio.backingBeat}
      bpm={take?.bpm ?? pianoTempo ?? bpm}
      audioTime={studio.audioTime}
      disabled={disabled}
      activeNotes={[...active, ...midi]}
      free={free}
      onPlay={(...args) => studio.perform(track, ...args)}
    />
  )
})
function App({ studio }: { studio: Studio }) {
  const { project, save, recording, practice, inStudio, take, review } = useSyncExternalStore(
    studio.subscribe,
    studio.snapshot,
  )
  const [opening, setOpening] = useState(false)
  const [focus, setFocus] = useState(false)
  function expand() {
    if (focus) {
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
      setFocus(false)
    } else {
      setFocus(true)
      if (document.fullscreenEnabled) void document.documentElement.requestFullscreen().catch(() => {})
    }
  }
  const toggleRoom = async () => {
    if (inStudio) studio.leaveStudio()
    else {
      setOpening(true)
      try {
        await studio.enterStudio()
      } catch {
        studio.notify('저장한 곡을 열지 못했어요. 브라우저의 저장소 설정을 확인해 주세요.')
      } finally {
        setOpening(false)
      }
    }
  }
  const [track, setTrack] = useState<Track>(() => tracks.find((t) => location.hash === '#' + t) ?? 'piano')
  const [panel, setPanel] = useState<Panel>()
  const [note, setNote] = useState<Note>()
  const [install, canInstall] = useState(!!installEvent)
  const [message, notify] = useState('')
  const edit = useCallback(
    (n: Note) => {
      if (studio.snapshot().recording) studio.record()
      if (studio.snapshot().playing) studio.pause()
      setNote(n)
      setPanel('edit')
    },
    [studio],
  )
  const [midi, lit] = useState<number[]>([])
  const [devices, setDevices] = useState<string[]>([])
  const [connected, connect] = useState(false)
  const currentTrack = useRef(track)
  currentTrack.current = track
  const [controller] = useState(
    () =>
      new Controller((key, v) => {
        if (document.hidden || document.querySelector('dialog[open]')) return () => {}
        const { main, left } = studio.snapshot().keyboard
        const style =
          currentTrack.current === 'piano' ? soundStyle(key < 60 ? (left ?? main) : main) : undefined
        const stop = studio.perform(currentTrack.current, key, v, style)
        lit((keys) => [...keys, key])
        return () => {
          stop()
          lit((keys) => {
            const copy = [...keys]
            const i = copy.indexOf(key)
            if (i !== -1) copy.splice(i, 1)
            return copy
          })
        }
      }, setDevices),
  )
  useEffect(() => {
    function release() {
      controller.releaseAll()
    }
    window.addEventListener('justplay:release', release)
    return () => {
      window.removeEventListener('justplay:release', release)
      controller.disconnect()
    }
  }, [controller])
  function choose(t: Track) {
    if (t === track) return
    if (location.hash) history.replaceState(null, '', '#' + t)
    controller.releaseAll()
    if (track === 'drums') studio.drumLoop.listen()
    if (practice) studio.practice(t)
    setTrack(t)
  }
  const timer = useRef(0)
  studio.notify = (text) => {
    window.clearTimeout(timer.current)
    notify(text)
    timer.current = window.setTimeout(() => notify(''), 3200)
  }
  function show(panel: Panel) {
    controller.releaseAll()
    if (recording) studio.record()
    if (['library', 'new', 'export', 'edit'].includes(panel) && studio.snapshot().playing) studio.pause()
    setPanel(panel)
  }
  useEffect(() => {
    const can = () => canInstall(true)
    const hide = () => {
      if (document.hidden) {
        studio.pause()
        void studio.flush()
      }
    }
    const save = () => {
      studio.finishTake()
      studio.releaseAll()
      void studio.flush()
    }
    const shortcuts = (e: KeyboardEvent) => {
      if (panel || studio.snapshot().review || e.target instanceof HTMLInputElement) return
      if (studio.snapshot().inStudio && (e.ctrlKey || e.metaKey) && e.code === 'KeyZ') {
        e.preventDefault()
        studio.history(e.shiftKey)
      } else if (e.code === 'Escape') {
        setFocus(false)
        studio.stop()
      }
    }
    function screenChanged() {
      if (!document.fullscreenElement) setFocus(false)
    }
    document.addEventListener('fullscreenchange', screenChanged)
    window.addEventListener('can-install', can)
    window.addEventListener('pagehide', save)
    window.addEventListener('keydown', shortcuts)
    document.addEventListener('visibilitychange', hide)
    return () => {
      document.removeEventListener('fullscreenchange', screenChanged)
      window.removeEventListener('can-install', can)
      window.removeEventListener('pagehide', save)
      window.removeEventListener('keydown', shortcuts)
      document.removeEventListener('visibilitychange', hide)
    }
  }, [panel, studio])
  const selector = (
    <nav aria-label="악기 선택">
      {tracks.map((t) => {
        const Icon = marks[t]
        return (
          <button
            className="choice"
            style={tint(t)}
            key={t}
            onClick={() => choose(t)}
            aria-pressed={track === t}
          >
            <Icon size={18} aria-hidden="true" />
            {labels[t]}
          </button>
        )
      })}
    </nav>
  )
  return (
    <div
      className={inStudio ? 'studio-view' : 'free-view' + (focus ? ' focus-view' : '')}
      onPointerDownCapture={(e) => {
        if (e.pointerType !== 'mouse' || e.button !== 0 || !(e.target instanceof Element)) return
        const button = e.target.closest('button')
        if (!button || button.closest('dialog')) return
        // Keep keys available for playing, even when a tempo field was being edited.
        e.preventDefault()
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
      }}
    >
      <header className="top">
        <div className="wrap">
          <div className="brand">
            <img src="./icon-192.png" alt="" />
            JustPlay
          </div>
          {!inStudio && !focus && selector}
          {inStudio && (
            <div className="project-name">
              <button onClick={() => show('rename')} title="프로젝트 이름 변경">
                <span>{project.name}</span>
                <Pencil size={14} />
              </button>
              <span className={'save ' + save} title="브라우저에 자동 저장">
                {save === 'saved' ? <Check size={14} /> : <HardDrive size={14} />}
                {save === 'saved' ? '저장됨' : save === 'pending' ? '저장 중' : '저장 실패'}
              </span>
            </div>
          )}
          <div className="actions">
            {!inStudio && <MasterVolume studio={studio} />}
            {!inStudio && (
              <RecordButton studio={studio} track={track} take={take} disabled={opening || !!review} />
            )}
            {!inStudio && <FreeMetro loop={studio.drumLoop} />}
            <button
              className="icon"
              disabled={!!take}
              aria-label="사용법"
              title="사용법"
              onClick={() => show('help')}
            >
              <CircleHelp size={19} />
            </button>
            {inStudio ? (
              <>
                <button aria-label="내 프로젝트" title="내 프로젝트" onClick={() => show('library')}>
                  <FolderOpen size={17} />
                  <span>내 프로젝트</span>
                </button>
                <button aria-label="새 프로젝트" title="새 프로젝트" onClick={() => show('new')}>
                  <Plus size={17} />
                  <span>새 프로젝트</span>
                </button>
                <button title="내보내기" aria-label="내보내기" onClick={() => show('export')}>
                  <Download size={16} />
                  <span>내보내기</span>
                </button>
              </>
            ) : (
              <button
                className="icon expand"
                title={focus ? '전체 화면 종료' : '전체 화면'}
                aria-label={focus ? '전체 화면 종료' : '전체 화면'}
                onClick={expand}
              >
                {focus ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
              </button>
            )}
            {!focus && (
              <button
                className={'room-switch' + (inStudio ? ' primary' : '')}
                disabled={opening || !!take}
                onClick={toggleRoom}
              >
                {inStudio ? (
                  <>
                    <ArrowLeft size={16} />
                    자유 연주
                  </>
                ) : (
                  <>
                    <PanelsTopLeft size={16} />
                    녹음실
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </header>
      <main className="wrap">
        {inStudio && selector}
        <section className="deck" style={tint(track)} aria-label={labels[track] + ' 연주'}>
          {tracks.map((t) => (
            <Activity key={t} mode={track === t ? 'visible' : 'hidden'}>
              <Keyboard
                studio={studio}
                track={t}
                disabled={!!panel || !!review}
                midi={track === t ? midi : noMidi}
                free={!inStudio}
              />
            </Activity>
          ))}
          {practice && <Practice studio={studio} track={practice} />}
          {!inStudio && track !== 'drums' && <LoopBacking loop={studio.drumLoop} />}
        </section>
        {inStudio && (
          <section className="arrange" aria-label="녹음과 합주">
            <Transport studio={studio} options={show} track={track} />
            <Timeline studio={studio} track={track} choose={choose} edit={edit} manage={() => show('manage')} />
          </section>
        )}
      </main>
      {review && <TakeEditor studio={studio} review={review} />}
      {panel && (
        <Dialog
          key={panel}
          studio={studio}
          panel={panel}
          install={
            install
              ? () => {
                  void installEvent?.prompt()
                  canInstall(false)
                }
              : undefined
          }
          close={() => setPanel(undefined)}
          note={note}
          edit={edit}
          track={track}
          show={show}
          midi={{
            connected,
            devices,
            available: Controller.supported(),
            toggle: async () => {
              if (connected) controller.disconnect()
              else await controller.connect()
              connect(!connected)
            },
          }}
        />
      )}
      {message && (
        <div className="toast" role="status">
          {message}
        </div>
      )}
    </div>
  )
}
function init() {
  const studio = new Studio()
  createRoot(document.getElementById('root')!).render(<App studio={studio} />)
  void preloadSamples().catch(() => {})
  window.addEventListener('pointerdown', studio.warm, { once: true })
}
init()
