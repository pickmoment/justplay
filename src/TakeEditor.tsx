import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Download, Play, Square, Trash2, Undo2, Volume2, X } from 'lucide-react'
import { clamp, labels, uid } from './project'
import { TakeRoll, pitch } from './TakeRoll'
import { NoteSound } from './SoundPicker'
import { adjustTiming } from './noteTiming'
import { drumNames } from './drums'
import { tint } from './Timeline'
import { saveProject } from './files'
import { writeMidi } from './midi'
import { reviewPlayback, type LiveTake } from './liveTake'
import type { Studio } from './studio'
import type { Note, Project, Track } from './types'

export function RecordButton({
  studio,
  track,
  take,
  disabled,
}: {
  studio: Studio
  track: Track
  take?: LiveTake
  disabled: boolean
}) {
  const [pulse, setPulse] = useState(-4)
  useLayoutEffect(() => {
    if (!take) return
    let frame = 0
    function paint() {
      setPulse(Math.max(-4, Math.floor(take!.beat(studio.audioTime()))))
      frame = requestAnimationFrame(paint)
    }
    paint()
    return () => cancelAnimationFrame(frame)
  }, [take, studio])
  const preparing = !!take && pulse < 0
  const label = !take ? '연주 녹음' : preparing ? '녹음 준비 취소' : '녹음 끝'
  return (
    <>
      <button
        className="take-button"
        disabled={disabled}
        aria-label={label}
        title={take ? label : '네 박을 센 뒤 연주 녹음'}
        aria-pressed={!!take}
        onClick={() => (take ? studio.finishTake() : studio.startTake(track))}
      >
        <i />
        <b>{!take ? '녹음' : preparing ? '취소' : Math.floor(pulse / 4) + 1 + ' · ' + ((pulse % 4) + 1)}</b>
      </button>
      {take && pulse < 1 && (
        <div className="take-guide" role="status">
          <small>
            {preparing ? '녹음 준비' : '녹음 중'} · {take.bpm} BPM
          </small>
          <strong key={pulse}>{preparing ? -pulse : '시작'}</strong>
          <div aria-hidden="true">
            {[0, 1, 2, 3].map((i) => (
              <i key={i} className={i <= pulse + 4 ? 'lit' : ''} />
            ))}
          </div>
        </div>
      )}
    </>
  )
}

function download(project: Project) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(writeMidi(project))
  link.download = project.name.replace(/[\\/:*?"<>|]/g, '-') + '.mid'
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}

type Review = NonNullable<ReturnType<Studio['snapshot']>['review']>
export function TakeEditor({ studio, review }: { studio: Studio; review: Review }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [p, setProject] = useState(review.project)
  const [id, select] = useState(p.notes[0].id)
  const [track, setTrack] = useState(p.notes[0].track)
  const [bar, page] = useState(Math.floor(p.notes[0].start / 4))
  const [playBar, setPlayBar] = useState<number>()
  const playing = playBar !== undefined
  const cursor = useRef<HTMLElement>(null)
  const stop = useRef<(() => void) | undefined>(undefined)
  const [saved, setSaved] = useState<boolean>()
  const [busy, saveBusy] = useState(false)
  const [error, fail] = useState('')
  const history = useRef<Project[]>([])
  const [revision, reset] = useState(0)
  const changing = useRef(false)
  const tracks = [...new Set(review.project.notes.map((n) => n.track))]
  const ordered = p.notes.filter((n) => n.track === track).sort((a, b) => a.start - b.start || b.midi - a.midi)
  const index = ordered.findIndex((n) => n.id === id)
  const note = ordered[index]
  const current = playBar ?? bar
  const from = current * 4
  const visible = ordered.filter((n) => n.start < from + 4 && n.start + n.duration > from)
  const modified = p !== review.project

  useLayoutEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => {
      stop.current?.()
      el.close()
    }
  }, [])
  useEffect(() => {
    void review.saved.then(setSaved)
  }, [review])

  function focus(n?: Note) {
    select(n?.id ?? '')
    if (n) {
      setTrack(n.track)
      page(Math.floor(n.start / 4))
    }
  }
  function edit(next: Project, group = false) {
    if (!group || !changing.current) {
      history.current.push(p)
      if (history.current.length > 80) history.current.shift()
    }
    changing.current = group
    setProject(next)
  }
  function undo() {
    const prev = history.current.pop()
    if (!prev) return
    setProject(prev)
    changing.current = false
    reset(revision + 1)
    focus(prev.notes.find((n) => n.id === id) ?? prev.notes.find((n) => n.track === track))
  }
  function change(patch: Partial<Note>, group = false) {
    const next =
      patch.start === undefined
        ? { ...note, ...patch }
        : adjustTiming(note, 'move', patch.start - note.start, p.bars)
    next.duration = Math.min(next.duration, p.bars * 4 - next.start)
    edit({ ...p, notes: p.notes.map((n) => (n.id === id ? next : n)) }, group)
    if (next.start !== note.start) page(Math.floor(next.start / 4))
  }
  function commitTiming(next: Note) {
    const original = p.notes.find((n) => n.id === next.id)
    if (
      !original ||
      (Math.abs(next.start - original.start) < 1e-9 && Math.abs(next.duration - original.duration) < 1e-9)
    )
      return
    edit({ ...p, notes: p.notes.map((n) => (n.id === next.id ? next : n)) })
    reset((v) => v + 1)
    select(next.id)
    if (next.start >= from + 4 || (next.start < from && original.start >= from))
      page(Math.floor(next.start / 4))
    else if (next.start + next.duration <= from) page(Math.ceil((next.start + next.duration) / 4) - 1)
  }
  function add(midi: number, start: number) {
    const next: Note = {
      id: uid(),
      track,
      midi,
      start,
      duration: Math.min(track === 'drums' ? 0.15 : 0.5, p.bars * 4 - start),
      velocity: 0.75,
      style: track === 'piano' ? note?.style : undefined,
    }
    edit({ ...p, notes: [...p.notes, next] })
    focus(next)
  }
  function listen(start: number) {
    const song = reviewPlayback(p, start)
    if (!song.notes.length) return
    const origin = studio.audioTime() + 0.04
    let frame = 0
    let page = start
    const tick = () => {
      const beat = start * 4 + (Math.max(0, studio.audioTime() - origin) * p.bpm) / 60
      if (beat >= (page + 1) * 4 && page < p.bars - 1) {
        page = Math.min(p.bars - 1, Math.floor(beat / 4))
        setPlayBar(page)
      }
      if (cursor.current) cursor.current.style.left = (beat % 4) * 25 + '%'
      frame = requestAnimationFrame(tick)
    }
    stop.current = studio.listenOnce(song, (active) => {
      if (active === null) {
        cancelAnimationFrame(frame)
        setPlayBar(undefined)
        stop.current = undefined
      }
    })
    if (stop.current) {
      setPlayBar(start)
      tick()
    }
  }
  async function save() {
    stop.current?.()
    saveBusy(true)
    fail('')
    try {
      if (!(await review.saved) || modified) await saveProject({ ...p, updated: Date.now() })
      studio.closeReview()
      studio.notify('녹음실의 내 프로젝트에 저장했습니다.')
    } catch {
      fail('저장하지 못했습니다. MIDI 파일을 내려받아 보관하세요.')
      saveBusy(false)
    }
  }
  const close = () => {
    if (busy) return
    if (
      (modified || !saved) &&
      !window.confirm(saved ? '편집을 취소하고 원래 녹음만 남길까요?' : '저장되지 않은 녹음을 닫을까요?')
    )
      return
    studio.closeReview()
  }
  const endChange = () => {
    changing.current = false
  }
  return (
    <dialog
      className="take-editor"
      ref={dialog}
      aria-labelledby="take-title"
      role="dialog"
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (!playing && !busy && (e.ctrlKey || e.metaKey) && e.code === 'KeyZ') {
          e.preventDefault()
          undo()
        }
      }}
    >
      <div className="take-heading">
        <h2 id="take-title">MIDI 편집</h2>
        <small>
          {p.bars}마디 · {p.bpm} BPM · {p.notes.length}개 음
        </small>
        <button className="icon" aria-label="편집 닫기" onClick={close}>
          <X size={19} />
        </button>
      </div>
      <div className="take-toolbar">
        <button
          className="primary"
          disabled={busy || !p.notes.length}
          onClick={() => (playing ? stop.current?.() : listen(0))}
        >
          {playing ? (
            <>
              <Square size={13} fill="currentColor" />
              정지
            </>
          ) : (
            <>
              <Play size={14} fill="currentColor" />
              전체 듣기
            </>
          )}
        </button>
        <button
          disabled={busy || playing || !p.notes.some((n) => n.start + n.duration > from)}
          onClick={() => listen(bar)}
        >
          여기부터 듣기
        </button>
        <div className="take-pages">
          <button
            disabled={playing || bar === 0}
            aria-label="이전 마디"
            onClick={() => {
              page(bar - 1)
              select('')
            }}
          >
            <ChevronLeft size={16} />
          </button>
          <select
            aria-label="마디 선택"
            disabled={playing}
            value={current}
            onChange={(e) => {
              page(+e.target.value)
              select('')
            }}
          >
            {Array.from({ length: p.bars }, (_, i) => (
              <option key={i} value={i}>
                {i + 1}마디
              </option>
            ))}
          </select>
          <button
            disabled={playing || bar === p.bars - 1}
            aria-label="다음 마디"
            onClick={() => {
              page(bar + 1)
              select('')
            }}
          >
            <ChevronRight size={16} />
          </button>
        </div>
      </div>
      <div className="take-tracks">
        {tracks.map((t) => (
          <button
            key={t}
            style={tint(t)}
            aria-pressed={track === t}
            onClick={() => {
              setTrack(t)
              focus(p.notes.find((n) => n.track === t))
            }}
          >
            {labels[t]}
          </button>
        ))}
        <button
          disabled={busy || playing}
          onClick={() =>
            add(
              note?.midi ?? ordered[0]?.midi ?? review.project.notes.find((n) => n.track === track)!.midi,
              from,
            )
          }
        >
          ＋ 음 추가
        </button>
      </div>
      <TakeRoll
        track={track}
        notes={visible}
        selected={note}
        from={from}
        bars={p.bars}
        cursor={cursor}
        playing={playing}
        busy={busy}
        select={select}
        add={add}
        commit={commitTiming}
      />
      <div
        className="take-inspect"
        inert={playing || busy}
        onBlur={endChange}
        onPointerUp={endChange}
        onKeyUp={endChange}
      >
        <div className="take-tools">
          <button aria-label="이전 음" disabled={index <= 0} onClick={() => focus(ordered[index - 1])}>
            <ChevronLeft size={16} />
          </button>
          <strong>{note ? index + 1 + ' / ' + ordered.length : '음 선택'}</strong>
          <button
            aria-label="다음 음"
            disabled={index + 1 >= ordered.length}
            onClick={() => focus(ordered[index + 1])}
          >
            <ChevronRight size={16} />
          </button>
          {note && (
            <>
              {track === 'piano' && <NoteSound style={note.style} change={(style) => change({ style })} />}
              <button
                onClick={() => {
                  const off = studio.perform(track, note.midi, note.velocity, note.style)
                  window.setTimeout(off, Math.min(1800, (note.duration * 60000) / p.bpm))
                }}
              >
                <Volume2 size={15} />한 음 듣기
              </button>
              <button
                className="danger"
                onClick={() => {
                  edit({ ...p, notes: p.notes.filter((n) => n.id !== id) })
                  focus(ordered[index + 1] ?? ordered[index - 1])
                }}
              >
                <Trash2 size={14} />
                삭제
              </button>
            </>
          )}
        </div>
        {note ? (
          <div className="take-fields" key={id + '-' + revision}>
            <label>
              {track === 'drums' ? '드럼 소리' : '음높이'}
              <select value={note.midi} onChange={(e) => change({ midi: +e.target.value })}>
                {(track === 'drums'
                  ? [...new Set([...Object.keys(drumNames).map(Number), note.midi])]
                  : Array.from({ length: 128 }, (_, i) => i)
                ).map((n) => (
                  <option value={n} key={n}>
                    {pitch(track, n)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              시작 마디
              <select
                value={Math.floor(note.start / 4) + 1}
                onChange={(e) => change({ start: (+e.target.value - 1) * 4 + (note.start % 4) })}
              >
                {Array.from({ length: p.bars }, (_, i) => (
                  <option key={i} value={i + 1}>
                    {i + 1}
                  </option>
                ))}
              </select>
            </label>
            <label>
              시작 박
              <input
                type="number"
                min={1}
                max={4.999}
                step={0.01}
                defaultValue={+((note.start % 4) + 1).toFixed(3)}
                onChange={(e) => {
                  if (e.target.value)
                    change(
                      { start: Math.floor(note.start / 4) * 4 + clamp(+e.target.value - 1, 0, 3.999) },
                      true,
                    )
                }}
                onBlur={(e) => {
                  e.target.value = String(+((note.start % 4) + 1).toFixed(3))
                }}
              />
            </label>
            <label>
              길이 (박)
              <input
                key={note.start}
                type="number"
                min={0.01}
                max={p.bars * 4 - note.start}
                step={0.01}
                defaultValue={+note.duration.toFixed(3)}
                onChange={(e) => {
                  if (e.target.value) change({ duration: Math.max(0.01, +e.target.value) }, true)
                }}
                onBlur={(e) => {
                  e.target.value = String(+note.duration.toFixed(3))
                }}
              />
            </label>
            <label>
              세기 {Math.round(note.velocity * 100)}%
              <input
                type="range"
                min={1}
                max={100}
                value={Math.round(note.velocity * 100)}
                onChange={(e) => change({ velocity: +e.target.value / 100 }, true)}
              />
            </label>
          </div>
        ) : (
          <p>막대를 선택해 음을 조절하거나 빈칸을 눌러 음을 추가하세요.</p>
        )}
      </div>
      <div className="take-footer">
        <small role="status">
          {error ||
            (saved === false
              ? '자동 저장 실패 · MIDI로 보관할 수 있어요'
              : saved === undefined
                ? '원본 저장 중…'
                : modified
                  ? '수정한 내용을 저장하세요'
                  : '내 프로젝트에 저장됨')}
        </small>
        <button disabled={busy || playing || !history.current.length} onClick={undo}>
          <Undo2 size={15} />
          되돌리기
        </button>
        <button disabled={busy || !p.notes.length} onClick={() => download(p)}>
          <Download size={15} />
          MIDI
        </button>
        <button className="primary" disabled={busy || !p.notes.length} onClick={save}>
          {busy ? '저장 중…' : saved && !modified ? '완료' : '저장 후 닫기'}
        </button>
      </div>
    </dialog>
  )
}
