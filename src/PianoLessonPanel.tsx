import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, Headphones, Import, RotateCcw, Square, X } from 'lucide-react'
import {
  beginning,
  cueGroups,
  exampleLesson,
  lesson,
  lessonHints,
  remainingNotes,
  strike,
  type Lesson,
} from './pianoLesson'
import { readPerformance } from './midi'
import { practiceSongs, practiceProject, practiceStages } from './practiceSongs'
import type { Studio } from './studio'
import { soundStyle } from './keyboardSounds'

function SongPicker({
  current,
  choose,
  close,
}: {
  current?: string
  choose: (song: Lesson) => void
  close: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [error, fail] = useState('')
  const [stage, setStage] = useState(() => practiceSongs.find((s) => s.name === current)?.stage ?? 0)
  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [])
  return createPortal(
    <dialog
      ref={dialog}
      aria-labelledby="lesson-title"
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div className="sheet lesson-picker">
        <div className="sheet-head">
          <h2 id="lesson-title">피아노 따라 치기</h2>
          <button className="icon" aria-label="닫기" onClick={close}>
            <X size={20} />
          </button>
        </div>
        <p>표시된 건반을 누르면 다음 음으로 넘어가요. 곡을 고른 뒤 듣기로 먼저 들어 보세요.</p>
        <button className="primary full" onClick={() => input.current?.click()}>
          <Import size={16} /> 내 MIDI 파일 선택
        </button>
        <input
          ref={input}
          type="file"
          hidden
          accept=".mid,.midi"
          onChange={async (e) => {
            const file = e.currentTarget.files?.[0]
            e.currentTarget.value = ''
            if (!file) return
            try {
              const bytes = await file.arrayBuffer()
              if (dialog.current?.open)
                choose(lesson(file.name.replace(/\.midi?$/i, ''), readPerformance(bytes)))
            } catch (err) {
              fail((err as Error).message)
            }
          }}
        />
        {error && <p role="alert">{error}</p>}
        <div className="lesson-stages" role="group" aria-label="연습 단계">
          {practiceStages.map((name, index) => (
            <button key={name} aria-pressed={stage === index} onClick={() => setStage(index)}>
              <small>{index + 1}단계</small>
              {name}
            </button>
          ))}
        </div>
        {practiceSongs.map(
          (song, i) =>
            song.stage === stage && (
              <div className="item" key={song.name}>
                <button onClick={() => choose(exampleLesson(practiceProject(song)))}>
                  <b>{String(i + 1).padStart(2, '0')}</b>
                  <span>
                    {song.name}
                    <small>{song.focus}</small>
                  </span>
                  <small>{song.bpm} BPM</small>
                </button>
              </div>
            ),
        )}
      </div>
    </dialog>,
    document.body,
  )
}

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
