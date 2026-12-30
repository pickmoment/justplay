import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Check, FilePenLine, Keyboard, Pencil, Play, Plus, Square, Trash2, Undo2 } from 'lucide-react'
import { deferredDialog } from './deferredDialog'
import { MelodyArea } from './MelodyArea'
import { library } from './songLibrary'
import { uid } from './project'
import type { Studio } from './studio'
import type { Lesson, TextCue } from './pianoLesson'
import type { TextScore } from './lessonText'
import {
  captureKeys,
  draftKey,
  insertStep,
  fixedLengths,
  measuredStep,
  previewSteps,
  readDraft,
  type Selection,
  type KeyStroke,
  type LengthMode,
} from './transcription'

const Editor = deferredDialog(() => import('./LessonEditor').then((m) => m.LessonEditor))
type Edit = Selection & { text: string }

function Candidate({ keys, mode, bpm }: { keys: KeyStroke[]; mode: LengthMode; bpm: number }) {
  const [now, setNow] = useState(0)
  useEffect(() => {
    if (typeof mode === 'number' || !keys.some((key) => key.end === undefined)) return
    const tick = () => setNow(performance.now())
    tick()
    const timer = window.setInterval(tick, 30)
    return () => window.clearInterval(timer)
  }, [keys, mode])
  const { symbol, token, label } = measuredStep(keys, mode, bpm, now)
  return (
    <output aria-label="기록할 음" title={token || '건반을 눌러 보세요'}>
      {symbol || '음 선택'}
      {label && <small>{label}</small>}
    </output>
  )
}

export function Transcription({
  studio,
  disabled,
  minusBound,
  finishing,
  setFinishing,
  close,
  choose,
}: {
  studio: Studio
  disabled: boolean
  minusBound: boolean
  finishing: boolean
  setFinishing: (value: boolean) => void
  close: () => void
  choose: (song: Lesson) => void
}) {
  const [id] = useState(uid)
  const [draft, setDraft] = useState(readDraft)
  const { name, source } = draft
  const { text, bpm } = source
  const [mode, setMode] = useState<LengthMode>('auto')
  const [keys, setKeys] = useState<KeyStroke[]>([])
  const [selection, setSelection] = useState({ from: text.length, to: text.length })
  const [editing, setEditing] = useState(false)
  const [history, setHistory] = useState<Edit[]>([])
  const [playing, setPlaying] = useState(false)
  const [cue, setCue] = useState<TextCue>()
  const [stored, setStored] = useState(true)
  const area = useRef<HTMLTextAreaElement>(null)
  const beforeEditor = useRef(source)
  const cancel = useRef<(() => void) | undefined>(undefined)
  const selected = selection.from !== selection.to
  const empty = !text.trim()

  useEffect(() => {
    try {
      if (text || name) localStorage.setItem(draftKey, JSON.stringify(draft))
      else localStorage.removeItem(draftKey)
      setStored(true)
    } catch {
      setStored(false)
    }
  }, [draft])

  useLayoutEffect(() => {
    studio.drumLoop.setScoreTempo(bpm)
  }, [studio, bpm])
  useLayoutEffect(() => () => studio.drumLoop.setScoreTempo(), [studio])

  useLayoutEffect(() => {
    if (disabled || finishing) return
    studio.transcriptionInput = captureKeys(setKeys)
    const hide = () => {
      if (document.hidden) cancel.current?.()
    }
    document.addEventListener('visibilitychange', hide)
    return () => {
      studio.transcriptionInput = undefined
      document.removeEventListener('visibilitychange', hide)
      cancel.current?.()
    }
  }, [studio, disabled, finishing])

  useLayoutEffect(() => {
    const input = area.current!
    if (document.activeElement === input) return
    input.setSelectionRange(selection.from, selection.to)
    if (selection.to === text.length && !playing) input.scrollTop = input.scrollHeight
  }, [text, selection, playing])

  const updateDraft = useCallback((name: string, source: TextScore) => {
    setDraft((d) => (d.name === name && d.source === source ? d : { name, source }))
  }, [])

  function change(edit: Edit) {
    cancel.current?.()
    setSelection({ from: edit.from, to: edit.to })
    setDraft({ name, source: { ...source, text: edit.text } })
  }
  function record(mark?: 'R' | '-') {
    if (!mark && !keys.length) return studio.notify('건반을 먼저 눌러 보세요.')
    const value = mark ?? measuredStep(keys, mode, bpm, performance.now()).token
    if (!value) return studio.notify('빠르기는 20~300 BPM으로 입력하세요.')
    const length = typeof mode === 'number' ? mode : mark ? source.division : undefined
    try {
      const next = insertStep(source, selection, value, length)
      setHistory((h) => [...h.slice(-99), { text, ...selection }])
      change(next)
    } catch (e) {
      studio.notify((e as Error).message)
    }
  }
  function undo() {
    if (!history.length) return
    change(history.at(-1)!)
    setHistory(history.slice(0, -1))
  }
  function listen(range: 'all' | 'recent' | Selection) {
    if (cancel.current) return cancel.current()
    try {
      const song = previewSteps(source, range)
      cancel.current = studio.listenOnce(song, (active, current) => {
        setPlaying(!!active)
        setCue(current)
        if (!active) cancel.current = undefined
      })
      if (!cancel.current) studio.notify('미리 듣기를 시작할 수 없어요.')
    } catch (e) {
      studio.notify((e as Error).message)
    }
  }

  useLayoutEffect(() => {
    if (disabled || finishing) return
    function shortcut(e: KeyboardEvent) {
      if (e.defaultPrevented || e.isComposing || document.querySelector('dialog[open]')) return
      const modified = e.ctrlKey || e.metaKey
      const enter = e.key === 'Enter' || e.code === 'NumpadEnter'
      if (
        e.target instanceof Element &&
        e.target.closest('input,select,textarea,[contenteditable=true],button') &&
        !(e.target === area.current && enter && modified)
      )
        return
      if (!enter && (modified || !(e.key === 'Backspace' || (e.code === 'Minus' && !minusBound)))) return
      e.preventDefault()
      if (e.repeat) return
      if (enter && modified) listen('all')
      else if (enter) record(e.shiftKey ? 'R' : undefined)
      else if (e.key === 'Backspace') undo()
      else record('-')
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  })

  function clearDraft() {
    try {
      localStorage.removeItem(draftKey)
    } catch {
      studio.notify('임시 채보를 지우지 못했어요.')
    }
  }
  function leave() {
    studio.releaseAll()
    setFinishing(false)
    close()
  }
  function finish() {
    if (empty && !name) return leave()
    cancel.current?.()
    studio.releaseAll()
    beforeEditor.current = source
    setFinishing(true)
  }
  function saved() {
    leave()
    studio.notify('내 연습곡에 저장했어요.')
  }
  function resume() {
    setFinishing(false)
    if (beforeEditor.current.text !== text) {
      setSelection({ from: text.length, to: text.length })
      setHistory([])
    }
  }
  function select(input: HTMLTextAreaElement) {
    setSelection({ from: input.selectionStart, to: input.selectionEnd })
  }
  return (
    <section className="transcription" aria-label="건반 채보">
      <div className="step-tools">
        <div className="step-entry">
          <strong className="step-label">
            <FilePenLine size={16} /> 채보 중
          </strong>
          <Candidate keys={keys} mode={mode} bpm={bpm} />
          <button
            className="step-add"
            aria-label="기록"
            aria-keyshortcuts="Enter"
            disabled={!keys.length}
            onClick={() => record()}
            title="현재 음 기록 (Enter)"
          >
            <Plus size={16} />
            기록 <kbd>Enter</kbd>
          </button>
          <select
            aria-label="기록할 음표 길이"
            value={mode}
            title="자동 감지는 누른 시간을 채보 BPM에 맞춰 음표로 바꿔요."
            onChange={(e) => {
              const value = e.target.value
              setMode(value === 'auto' || value === 'dotted' ? value : +value)
              e.target.blur()
            }}
          >
            <option value="auto">자동 감지</option>
            <option value="dotted" title="자동 감지 (점음표 포함)">
              자동+점음표
            </option>
            {fixedLengths.map((n) => (
              <option key={n} value={n}>
                {n === 1 ? '온음표' : n + '분음표'}
              </option>
            ))}
          </select>
          <button onClick={() => record('R')} title="쉼표 (Shift + Enter)">
            쉼표
          </button>
          <button
            disabled={empty}
            onClick={() => record('-')}
            title={minusBound ? '앞 음 연장' : '앞 음 연장 (-)'}
          >
            연장
          </button>
          <button
            disabled={!history.length}
            aria-label="기록 취소"
            title="기록 취소 (Backspace)"
            onClick={undo}
          >
            <Undo2 size={16} />
          </button>
        </div>
        <div className="step-playback">
          <label className="step-tempo">
            <input
              type="number"
              min={20}
              max={300}
              aria-label="채보 빠르기"
              value={bpm || ''}
              onChange={(e) => {
                cancel.current?.()
                setDraft({ name, source: { ...source, bpm: +e.target.value } })
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur()
              }}
            />
            BPM
          </label>
          <button disabled={empty} onClick={() => listen('all')} title="전체 듣기 / 정지 (Ctrl + Enter)">
            {playing ? (
              <>
                <Square size={13} fill="currentColor" />
                정지
              </>
            ) : (
              <>
                <Play size={13} fill="currentColor" />
                전체 듣기
              </>
            )}
          </button>
          <button disabled={empty || playing} onClick={() => listen(selected ? selection : 'recent')}>
            {selected ? '선택 듣기' : '최근 2마디'}
          </button>
          <button className="step-end" onClick={finish}>
            <Check size={15} />
            채보 종료
          </button>
        </div>
      </div>
      <div className="step-score">
        <MelodyArea
          ref={area}
          rows={2}
          aria-label="채보 텍스트"
          spellCheck={false}
          value={text}
          cue={!playing && selected && !editing ? selection : cue}
          placeholder="음이나 화음을 찾아 기록 또는 Enter를 누르세요."
          onFocus={() => setEditing(true)}
          onBlur={(e) => {
            setEditing(false)
            select(e.currentTarget)
          }}
          onSelect={(e) => select(e.currentTarget)}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && !e.nativeEvent.isComposing) e.currentTarget.blur()
          }}
          onChange={(e) => {
            cancel.current?.()
            setHistory([])
            select(e.currentTarget)
            setDraft({ name, source: { ...source, text: e.target.value } })
          }}
        />
        <button
          className="step-edit"
          aria-label={editing ? '건반 입력' : '편집'}
          title={editing ? '건반으로 돌아가기 (Esc)' : '텍스트 편집'}
          onPointerDown={(e) => e.preventDefault()}
          onClick={() => (editing ? area.current?.blur() : area.current?.focus())}
        >
          {editing ? (
            <>
              <Keyboard size={15} />
              건반
            </>
          ) : (
            <>
              <Pencil size={14} />
              편집
            </>
          )}
        </button>
        <button
          aria-label="채보 초안 삭제"
          title="초안 삭제"
          disabled={empty && !name}
          onClick={() => {
            if (window.confirm('작성 중인 채보를 삭제하고 종료할까요?')) {
              clearDraft()
              leave()
            }
          }}
        >
          <Trash2 size={15} />
        </button>
      </div>
      {!stored && <small role="alert">임시 저장이 안 돼요. 종료할 때 내 연습곡에 저장해 주세요.</small>}
      {finishing && (
        <Editor
          studio={studio}
          initial={{ id, name, source, updated: 0 }}
          back={resume}
          close={resume}
          save={async (song) => {
            await library.save(song)
            clearDraft()
          }}
          choose={(song) => {
            leave()
            choose(song)
          }}
          transcription={{
            update: updateDraft,
            saved,
            later: () => {
              if (stored) leave()
              else window.alert('임시 저장이 안 돼요. 내 연습곡에 저장하거나 텍스트를 복사해 주세요.')
            },
          }}
        />
      )}
    </section>
  )
}
