import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import {
  Repeat2,
  Play,
  Square,
  Undo2,
  Trash2,
  Save,
  Metronome,
  Grid2X2,
  Minus,
  Plus,
  SlidersHorizontal,
} from 'lucide-react'
import { deferredDialog } from './deferredDialog'
import { clamp } from './project'
import type { DrumLoop } from './drumLoop'

const LoopEditor = deferredDialog(() => import('./LoopEditor').then((m) => m.LoopEditor))

export function LoopSwitch({ loop }: { loop: DrumLoop }) {
  const { open, synced } = useSyncExternalStore(loop.subscribe, loop.snapshot)
  return (
    <button
      type="button"
      className="loop-switch"
      disabled={synced}
      aria-pressed={open}
      aria-label="드럼 루프"
      onClick={loop.toggle}
    >
      <Repeat2 size={17} />
      루프
    </button>
  )
}

export function LoopStrip({ loop }: { loop: DrumLoop }) {
  const { open, armed, running, snap, bars, layers, canRestore, synced, autoStart } = useSyncExternalStore(
    loop.subscribe,
    loop.snapshot,
  )
  const [saving, setSaving] = useState(false)
  const [editing, setEditing] = useState(false)
  const head = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!running) return
    let frame = 0
    function paint() {
      if (head.current) head.current.style.left = (loop.beat / (bars * 4)) * 100 + '%'
      frame = requestAnimationFrame(paint)
    }
    paint()
    return () => cancelAnimationFrame(frame)
  }, [running, loop, bars])
  if (!open) return null
  const count = layers.length
  const label = synced ? '연주 녹음' : running ? (armed ? '쌓는 중' : '재생 중') : armed ? '입력 대기' : '정지'
  return (
    <section className="loop-strip" aria-label="루프 연주" inert={synced}>
      <div className="loop-transport">
        <button
          className="loop-play"
          aria-label={running ? '루프 정지' : '루프 재생'}
          title="재생 · 정지 (P)"
          onClick={loop.togglePlay}
        >
          {running ? <Square size={14} fill="currentColor" /> : <Play size={16} fill="currentColor" />}
        </button>
        <button
          aria-pressed={armed}
          className="loop-arm"
          title="새 타격 쌓기 켜기 · 끄기 (B)"
          onClick={loop.toggleArm}
        >
          <i />
          쌓기
        </button>
        <select
          value={bars}
          aria-label="루프 길이"
          disabled={!!count}
          title={count ? '비우면 길이를 바꿀 수 있어요' : '루프 길이'}
          onChange={(e) => {
            loop.setBars(+e.target.value)
            e.target.blur()
          }}
        >
          {[1, 2, 4].map((n) => (
            <option key={n} value={n}>
              {n}마디
            </option>
          ))}
        </select>
      </div>
      <div className="loop-display">
        <select
          aria-label="루프 쌓기 시작 방식"
          title={autoStart ? '쌓기를 켜면 바로 시작' : '첫 타격을 1박으로 시작'}
          value={autoStart ? 'auto' : 'hit'}
          onChange={(e) => {
            loop.setAutoStart(e.target.value === 'auto')
            e.target.blur()
          }}
        >
          <option value="hit">첫 타격</option>
          <option value="auto">자동 시작</option>
        </select>
        <span className="loop-status" role="status">
          {label}
          {!!count && <b>{count}겹</b>}
        </span>
        <div className="loop-meter" aria-hidden="true">
          {loop.steps().map((v, i) => (
            <i key={i} className={v ? 'filled' : ''} style={v ? { height: 36 + v * 64 + '%' } : undefined} />
          ))}
          {running && <div className="loop-head" ref={head} />}
        </div>
        <button
          className="loop-edit"
          aria-label="루프 편집"
          aria-haspopup="dialog"
          disabled={!count}
          onClick={() => {
            window.dispatchEvent(new Event('justplay:release'))
            if (loop.hasNotes) setEditing(true)
          }}
        >
          <SlidersHorizontal size={15} />
          편집
        </button>
      </div>
      <div className="loop-tools">
        <button
          aria-pressed={snap}
          aria-label="루프 박자 보정"
          title="16분음표에 맞추기"
          onClick={loop.toggleSnap}
        >
          <Grid2X2 size={16} />
          <span>박자 보정</span>
        </button>
        <button
          disabled={!count && !canRestore}
          aria-label="루프 되돌리기"
          title={canRestore ? '비우기 취소 (Z)' : '마지막 한 겹 취소 (Z)'}
          onClick={loop.undo}
        >
          <Undo2 size={17} />
        </button>
        <button disabled={!count} aria-label="루프 비우기" title="루프 비우기" onClick={loop.clear}>
          <Trash2 size={16} />
        </button>
        <button
          disabled={!count || saving}
          aria-label="루프 저장"
          title="녹음실에 새 곡으로 저장"
          onClick={async () => {
            setSaving(true)
            try {
              await loop.save()
            } finally {
              setSaving(false)
            }
          }}
        >
          <Save size={16} />
          <span>저장</span>
        </button>
      </div>
      {editing && <LoopEditor loop={loop} close={() => setEditing(false)} />}
    </section>
  )
}

export function FreeTempo({ loop }: { loop: DrumLoop }) {
  const synced = useSyncExternalStore(loop.subscribe, () => loop.snapshot().synced)
  const bpm = useSyncExternalStore(loop.subscribe, () => loop.tempo)
  const scoreTempo = useSyncExternalStore(loop.subscribe, () => loop.snapshot().scoreTempo)
  if (scoreTempo !== undefined) return <span>채보 {scoreTempo} BPM</span>
  const tempo = (v: number) => loop.setTempo(clamp(Math.round(v) || bpm, 40, 240))
  return (
    <div className="ins-octave drum-tempo" inert={synced}>
      <button aria-label="템포 낮추기" disabled={bpm <= 40} onClick={() => tempo(bpm - 1)}>
        <Minus size={15} />
      </button>
      <label>
        <input
          type="number"
          inputMode="numeric"
          min={40}
          max={240}
          aria-label="자유 연주 템포"
          defaultValue={bpm}
          key={bpm}
          onFocus={(e) => e.target.select()}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
          }}
          onBlur={(e) => {
            tempo(+e.target.value)
            e.target.value = String(clamp(Math.round(+e.target.value) || bpm, 40, 240))
          }}
        />{' '}
        BPM
      </label>
      <button aria-label="템포 높이기" disabled={bpm >= 240} onClick={() => tempo(bpm + 1)}>
        <Plus size={15} />
      </button>
    </div>
  )
}

export function FreeMetro({ loop }: { loop: DrumLoop }) {
  const synced = useSyncExternalStore(loop.subscribe, () => loop.snapshot().synced)
  const on = useSyncExternalStore(loop.subscribe, () => loop.snapshot().metro)
  const indicator = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!on) return
    let frame = 0
    function tick() {
      const beat = loop.beat % 4
      if (indicator.current) {
        indicator.current.textContent = String(1 + Math.floor(beat))
        indicator.current.style.opacity = beat % 1 < 0.28 ? '1' : '.65'
      }
      frame = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(frame)
  }, [loop, on])
  return (
    <button
      className="icon free-metro"
      disabled={synced}
      onClick={loop.toggleMetro}
      aria-label="메트로놈"
      title="메트로놈"
      aria-pressed={on}
    >
      <Metronome size={18} />
      {on && <span aria-hidden ref={indicator} />}
    </button>
  )
}

export function LoopBacking({ loop }: { loop: DrumLoop }) {
  const { running, metro, layers, synced } = useSyncExternalStore(loop.subscribe, loop.snapshot)
  if (!running && !metro) return null
  return (
    <div className="free-backing">
      <FreeTempo loop={loop} />
      <button className="loop-backing" disabled={synced} onClick={loop.stop}>
        <Square size={11} fill="currentColor" />
        {running && layers.length ? '드럼 루프' : '메트로놈'} 정지
      </button>
    </div>
  )
}
