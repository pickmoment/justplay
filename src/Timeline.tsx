import {
  useEffect,
  useSyncExternalStore,
  useMemo,
  useRef,
  useState,
  memo,
  type CSSProperties,
  type PointerEvent,
} from 'react'
import {
  Piano,
  Guitar,
  GuitarElectric,
  Drum,
  Metronome,
  Repeat2,
  Undo2,
  Redo2,
  Play,
  Pause,
  SkipBack,
  ChevronDown,
  Grid2X2,
  Volume2,
  VolumeX,
  Square,
  PenLine,
  GraduationCap,
} from 'lucide-react'
import { labels, colors, clamp, uid, nameOf } from './project'
import { tracks, position, audible, type Track, type Note } from './types'
import type { Studio } from './studio'

export const marks = { piano: Piano, guitar: Guitar, bass: GuitarElectric, drums: Drum }
export const tint = (t: Track) => ({ '--accent': colors[t] }) as CSSProperties
export function Slider({ name, value, set }: { name: string; value: number; set: (value: number) => void }) {
  return (
    <input
      className="slider"
      type="range"
      aria-label={name}
      title={name + ' ' + Math.round(value * 100) + '%'}
      min="0"
      max="100"
      style={{ '--level': value * 100 + '%' } as CSSProperties}
      value={Math.round(value * 100)}
      onChange={(e) => set(+e.target.value / 100)}
      onPointerUp={(e) => e.currentTarget.blur()}
    />
  )
}
function Beat({ studio }: { studio: Studio }) {
  const el = useRef<HTMLSpanElement>(null)
  const running = studio.snapshot().playing
  const cursor = running ? null : studio.beat
  useEffect(() => {
    let frame = 0
    let previous = -1
    const paint = () => {
      const beat = Math.floor(studio.beat)
      if (el.current && previous !== beat) {
        previous = beat
        el.current.textContent = [Math.floor(beat / 4) + 1, (beat % 4) + 1]
          .map((n) => String(n).padStart(2, '0'))
          .join(' : ')
      }
      if (running) frame = requestAnimationFrame(paint)
    }
    paint()
    return () => cancelAnimationFrame(frame)
  }, [studio, running, cursor])
  return <span className="beat" title="마디와 박자" ref={el} />
}
export function MasterVolume({ studio }: { studio: Studio }) {
  const { volume } = studio.snapshot()
  const previous = useRef(0.85)
  return (
    <div className="master">
      <button
        className="icon"
        aria-label="전체 음소거"
        aria-pressed={!volume}
        title="전체 음소거"
        onClick={() => {
          if (volume) previous.current = volume
          studio.setMaster(volume ? 0 : previous.current)
        }}
      >
        {volume ? <Volume2 size={18} /> : <VolumeX size={18} />}
      </button>
      <Slider name="전체 볼륨" value={volume} set={studio.setMaster} />
    </div>
  )
}
export function PlayRecord({ studio }: { studio: Studio }) {
  const playing = useSyncExternalStore(studio.subscribe, () => studio.snapshot().playing)
  const recording = useSyncExternalStore(studio.subscribe, () => studio.snapshot().recording)
  return (
    <>
      <button
        className="play"
        aria-label={playing ? '일시 정지' : '재생'}
        title={playing ? '일시 정지' : '재생'}
        onClick={studio.togglePlay}
      >
        {playing ? <Pause fill="currentColor" size={19} /> : <Play size={19} fill="currentColor" />}
      </button>
      <button
        className="rec"
        aria-pressed={recording}
        aria-label={recording ? '녹음 끝' : '녹음'}
        title={recording ? '녹음 끝' : '녹음'}
        onClick={studio.record}
      >
        <i />
      </button>
    </>
  )
}

type Options = 'timing' | 'snap'
export function Transport({
  studio,
  options,
  track,
}: {
  studio: Studio
  options: (which: Options) => void
  track: Track
}) {
  const { project: p, loop, metro, canRedo, canUndo, playing, recording } = studio.snapshot()
  return (
    <div className="transport">
      <div className="controls">
        <button title="처음으로" aria-label="처음으로" className="icon" onClick={() => studio.seek(0)}>
          <SkipBack size={18} fill="currentColor" />
        </button>
        <button className="icon" title="정지" aria-label="정지" onClick={studio.stop}>
          <Square size={16} fill="currentColor" />
        </button>
        <PlayRecord studio={studio} />
        <button
          title="루프 반복"
          aria-label="루프 반복"
          className="icon"
          aria-pressed={loop}
          onClick={studio.toggleLoop}
        >
          <Repeat2 size={21} />
        </button>
      </div>
      <div className="tempos">
        <Beat studio={studio} />
        <button className="tempo" aria-label="템포와 마디 설정" onClick={() => options('timing')}>
          <b>{p.bpm}</b> BPM <ChevronDown size={13} />
        </button>
        <button className="bar-count" onClick={() => options('timing')}>
          {p.bars}마디 <ChevronDown size={13} />
        </button>
      </div>
      <div className="toggles">
        <button
          className="icon"
          aria-label="메트로놈"
          title="메트로놈"
          aria-pressed={metro}
          onClick={studio.toggleMetro}
        >
          <Metronome size={18} />
        </button>
        <button
          className="snap"
          aria-label="박자 보정"
          aria-pressed={p.quantize > 0}
          title="박자 보정"
          onClick={() => options('snap')}
        >
          <Grid2X2 size={16} />
          <span>{p.quantize ? '보정 ' + Math.round(p.quantize * 100) + '%' : '박자 보정'}</span>
        </button>
        <button
          className="snap practice"
          aria-label="따라 연주"
          title="선택한 악기를 빼고 따라 연주"
          aria-pressed={!!studio.snapshot().practice}
          onClick={() => studio.practice(studio.snapshot().practice ? null : track)}
        >
          <GraduationCap size={18} />
          <span>따라 연주</span>
        </button>
      </div>
      <div className="history">
        <button
          className="icon"
          aria-label="실행 취소"
          title="실행 취소 (Ctrl+Z)"
          disabled={!canUndo}
          onClick={() => studio.history()}
        >
          <Undo2 size={18} />
        </button>
        <button
          className="icon"
          aria-label="다시 실행"
          title="다시 실행 (Ctrl+Shift+Z)"
          disabled={!canRedo}
          onClick={() => studio.history(true)}
        >
          <Redo2 size={18} />
        </button>
      </div>
      <MasterVolume studio={studio} />
      {recording && (
        <div role="status" className="recording">
          {playing ? '녹음 중 · 다시 누르면 녹음 끝' : '녹음 대기 · 첫 음을 연주하면 시작됩니다'}
        </div>
      )}
    </div>
  )
}
type RollProps = { notes: Note[]; bars: number; quantize: number; t: Track; edit: (n: Note) => void }
function sameRoll(a: RollProps, b: RollProps) {
  return (
    a.t === b.t &&
    a.bars === b.bars &&
    a.quantize === b.quantize &&
    a.edit === b.edit &&
    (a.notes === b.notes || (a.notes.length === b.notes.length && a.notes.every((n, i) => n === b.notes[i])))
  )
}
const Roll = memo(function Roll({ notes: subset, bars, quantize, t, edit }: RollProps) {
  let min = 127,
    max = 0
  for (const note of subset) {
    min = Math.min(min, note.midi)
    max = Math.max(max, note.midi)
  }
  const len = bars * 4
  function create(e: React.MouseEvent<HTMLDivElement>) {
    const box = e.currentTarget.getBoundingClientRect()
    const start = clamp(Math.floor(((e.clientX - box.left) / box.width) * len * 4) / 4, 0, len - 0.25)
    const pitch = subset.length
      ? max - Math.round(((e.clientY - box.top) / box.height) * (max - min))
      : { piano: 60, guitar: 52, bass: 40, drums: 36 }[t]
    edit({ track: t, id: uid(), midi: pitch, start, duration: t === 'drums' ? 0.15 : 0.5, velocity: 0.75 })
  }
  return (
    <div className="lane" onClick={create} title="빈 곳을 누르면 노트 추가">
      {subset.map((n) => {
        const x = (position(n, { bars, quantize }) * 100) / len
        const y = max === min ? 50 : 18 + (64 * (max - n.midi)) / (max - min)
        return (
          <i
            key={n.id}
            className="note"
            onClick={(e) => {
              e.stopPropagation()
              edit(n)
            }}
            title={nameOf(n.midi) + ' 편집'}
            style={{
              left: x + '%',
              top: y + '%',
              width: Math.min(100 - x, ((t === 'drums' ? 0.14 : n.duration) * 100) / len) + '%',
              opacity: 0.51 + 0.49 * n.velocity,
            }}
          />
        )
      })}
    </div>
  )
}, sameRoll)
function Head({ studio }: { studio: Studio }) {
  const el = useRef<HTMLDivElement>(null)
  const running = studio.snapshot().playing
  const cursor = running ? null : studio.beat / studio.snapshot().project.bars
  useEffect(() => {
    let frame = 0
    const paint = () => {
      if (el.current) el.current.style.left = (studio.beat / (4 * studio.snapshot().project.bars)) * 100 + '%'
      if (running) frame = requestAnimationFrame(paint)
    }
    paint()
    return () => cancelAnimationFrame(frame)
  }, [studio, running, cursor])
  return (
    <div className="head">
      <div ref={el} />
    </div>
  )
}
export function Timeline({
  studio,
  track,
  choose,
  edit,
  manage,
}: {
  studio: Studio
  track: Track
  choose: (t: Track) => void
  edit: (n: Note) => void
  manage: () => void
}) {
  const { project: p, recording } = studio.snapshot()
  const lanes = useMemo(() => {
    const result: Record<Track, Note[]> = { piano: [], guitar: [], bass: [], drums: [] }
    for (const note of p.notes) result[note.track].push(note)
    return result
  }, [p.notes])
  const [drag, setDrag] = useState(false)
  function scrub(e: PointerEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect()
    studio.seek(clamp(((e.clientX - rect.left) / rect.width) * p.bars * 4, 0, p.bars * 4 - 0.01))
  }
  const stride = 2 ** Math.max(0, Math.ceil(Math.log2(p.bars / 8)))
  return (
    <div
      className={'score' + (recording ? ' armed' : '')}
      style={{ '--bar': 100 / p.bars + '%', '--quarter': 25 / p.bars + '%' } as CSSProperties}
    >
      <div className="ruler">
        <button className="edit-link" onClick={manage}>
          <PenLine size={13} />
          트랙 편집
        </button>
        <div
          className="ticks"
          title="연주 위치 변경"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId)
            setDrag(true)
            scrub(e)
          }}
          onPointerMove={(e) => {
            if (drag) scrub(e)
          }}
          onLostPointerCapture={() => setDrag(false)}
        >
          {Array.from({ length: p.bars }, (_, i) =>
            i % stride === 0 ? (
              <span style={{ left: (i * 100) / p.bars + '%' }} key={i}>
                {i + 1}
              </span>
            ) : null,
          )}
        </div>
      </div>
      {tracks.map((t) => {
        const mute = !audible(p.mixer, t),
          mix = p.mixer[t],
          Icon = marks[t]
        const set = (patch: Partial<typeof mix>, remember = true) =>
          studio.change({ ...p, mixer: { ...p.mixer, [t]: { ...mix, ...patch } } }, remember)
        return (
          <div
            className={'track' + (track === t ? ' current' : '') + (mute ? ' silent' : '')}
            key={t}
            style={tint(t)}
          >
            <div className="track-controls">
              <button className="track-title" onClick={() => choose(t)} title={labels[t] + ' 선택'}>
                <Icon size={17} />
                {labels[t]}
              </button>
              <button
                aria-label={labels[t] + ' 음소거'}
                className="mute"
                title="음소거"
                aria-pressed={mix.muted}
                onClick={() => set({ muted: !mix.muted })}
              >
                M
              </button>
              <button
                aria-label={labels[t] + ' 솔로'}
                className="solo"
                title="솔로"
                aria-pressed={mix.solo}
                onClick={() => set({ solo: !mix.solo })}
              >
                S
              </button>
              <Slider name={labels[t] + ' 볼륨'} value={mix.volume} set={(volume) => set({ volume }, false)} />
            </div>
            <Roll notes={lanes[t]} bars={p.bars} quantize={p.quantize} t={t} edit={edit} />
          </div>
        )
      })}
      <Head studio={studio} />
    </div>
  )
}
