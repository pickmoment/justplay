import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { deferredDialog } from './deferredDialog'
import { ChevronDown, Headphones, RotateCcw, Square, X } from 'lucide-react'
import { beginning, cueGroups, lessonHints, remainingNotes, strike, type Lesson } from './pianoLesson'
import type { Studio } from './studio'
import { soundStyle } from './keyboardSounds'

const SongPicker = deferredDialog(() => import('./SongPicker').then((m) => m.SongPicker))

export function usePianoLesson(studio: Studio | undefined, disabled: boolean) {
  const [song, setSong] = useState<Lesson>()
  const [picking, pick] = useState(false)
  const [progress, setProgress] = useState(beginning)
  const [memory, setMemory] = useState(false)
  const [preview, setPreview] = useState<number[] | null>(null)
  const cancel = useRef<(() => void) | undefined>(undefined)
  const groups = useMemo(() => (song ? cueGroups(song) : []), [song])
  const active = !!studio && !!song
  function stop() {
    cancel.current?.()
    cancel.current = undefined
    setPreview(null)
  }
  function change(next?: Lesson) {
    stop()
    studio?.releaseAll()
    if (next && !studio?.snapshot().take) studio?.drumLoop.stop()
    setSong(next)
    if (!next) setMemory(false)
    setProgress(beginning)
    pick(false)
  }
  function open() {
    stop()
    studio?.releaseAll()
    pick(true)
  }
  useLayoutEffect(() => {
    if (!studio || !active || disabled || picking) return
    studio.pianoInput = (midi) => {
      if (!cancel.current) setProgress((p) => strike(groups, p, midi))
    }
    const hide = () => {
      if (document.hidden) stop()
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') stop()
    }
    document.addEventListener('visibilitychange', hide)
    window.addEventListener('keydown', escape)
    return () => {
      studio.pianoInput = undefined
      document.removeEventListener('visibilitychange', hide)
      window.removeEventListener('keydown', escape)
      stop()
    }
  }, [studio, active, disabled, picking, groups])
  const { targets, upcoming } = lessonHints(groups, progress, memory)
  const mistake = active && memory && !preview ? progress.mistake : null
  function toggleMemory() {
    setMemory((value) => !value)
    setProgress((p) => ({ ...p, mistake: null }))
  }
  const tools = active && (
    <div className="lesson-tools" role="group" aria-label="피아노 따라 치기">
      <button className="lesson-name" title={song.name + ' · 곡 바꾸기'} aria-haspopup="dialog" onClick={open}>
        <span>{song.name}</span>
        <ChevronDown size={16} />
      </button>
      {song.parts.length > 1 && (
        <select
          aria-label="연습 파트"
          value={song.selected}
          onChange={(e) => {
            change({ ...song, selected: e.target.value })
            e.target.blur()
          }}
        >
          {song.combined && <option value="">피아노 전체</option>}
          {song.parts.map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
      )}
      <button
        className="lesson-listen"
        disabled={!!studio.snapshot().take}
        aria-label={preview ? '듣기 중지' : '듣기'}
        onClick={() => {
          if (preview) stop()
          else {
            const style = soundStyle(studio.snapshot().keyboard.main)
            const playback = style
              ? { ...song, notes: song.notes.map((n) => (n.track === 'piano' ? { ...n, style } : n)) }
              : song
            cancel.current = studio.listenOnce(playback, (notes) => {
              if (!notes) cancel.current = undefined
              setPreview(notes)
            })
          }
        }}
      >
        {preview ? (
          <>
            <Square size={14} fill="currentColor" />
            중지
          </>
        ) : (
          <>
            <Headphones size={16} />
            듣기
          </>
        )}
      </button>
      <button className="lesson-reset" aria-label="처음부터" title="처음부터" onClick={() => change(song)}>
        <RotateCcw size={15} />
        <span>처음부터</span>
      </button>
      <button
        className="lesson-exit"
        aria-label="따라 치기 종료"
        title="따라 치기 종료"
        onClick={() => change()}
      >
        <X size={17} />
      </button>
    </div>
  )
  const panel = (describe: (notes: number[]) => React.ReactNode) =>
    active && (
      <section className="lesson" aria-label="연습 안내">
        <div className="lesson-status" role="status">
          {preview ? (
            <strong>듣는 중</strong>
          ) : progress.index === groups.length ? (
            <strong>끝까지 연주했어요!</strong>
          ) : memory && mistake === null ? (
            <strong>기억나는 대로 연주해 보세요</strong>
          ) : (
            <>
              {mistake !== null && (
                <div className="lesson-miss">
                  <strong>오답</strong>
                  <b>{describe([mistake])}</b>
                </div>
              )}
              <div>
                <strong>{memory ? '정답' : progress.mistake !== null ? '다시' : '지금'}</strong>
                <b>{describe(targets)}</b>
              </div>
              {upcoming.length > 0 && (
                <div className="lesson-next">
                  <strong>다음</strong>
                  <b>{describe(upcoming)}</b>
                </div>
              )}
            </>
          )}
          <span>
            {Math.min(progress.index + 1, groups.length)} / {groups.length}
          </span>
        </div>
        <progress value={progress.index} max={groups.length} aria-label="연습 진행률" />
      </section>
    )
  return {
    active,
    memory,
    toggleMemory,
    mistake,
    // Keep the same playable range even when the answer is hidden.
    pending: targets.length ? targets : remainingNotes(groups, progress),
    open,
    tools,
    panel,
    targets,
    upcoming,
    preview,
    picking,
    picker: studio && picking && <SongPicker current={song?.name} choose={change} close={() => pick(false)} />,
  }
}
