import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ArrowLeft, Check, Copy, Headphones, Mic, Music2, Play, Square } from 'lucide-react'
import { HummingPanel } from './HummingPanel'
import { MelodyArea } from './MelodyArea'
import {
  melodyPrompt,
  melodyRequests,
  scoreMeter,
  textMeters,
  textPreview,
  textLimit,
  type TextScore,
} from './lessonText'
import { lessonDuration, type Lesson, type TextCue } from './pianoLesson'
import type { Studio } from './studio'
import type { PersonalSong } from './songLibrary'

export function SongDialog({ children, close }: { children: ReactNode; close?: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [])
  return createPortal(
    <dialog
      ref={dialog}
      className="song-picker"
      aria-labelledby="lesson-title"
      closedby={close ? 'closerequest' : 'none'}
      onCancel={(e) => {
        e.preventDefault()
        close?.()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close?.()
      }}
    >
      <div className="sheet lesson-picker">{children}</div>
    </dialog>,
    document.body,
  )
}

function scoreExamples({ beats, beatUnit, label, example }: ReturnType<typeof scoreMeter>) {
  const solfege = example.replace(/([A-G])4/g, (_, note) => '도레미파솔라시'['CDEFGAB'.indexOf(note)])
  const half = beatUnit * 2
  return [
    ['계이름', label === '4/4' ? '도 레 미 도 | 미 파 솔 -' : solfege],
    ['음이름', example],
    [
      '화음과 반복',
      label === '4/4'
        ? '([도 미 솔]:8@100 R:8 솔:4@75)*2 | [C4:2 E4:4@72 G4:8]@90 A4:4 쉼:4'
        : `([도 미 솔]:${half}@100 솔:${half}@75)*${beats} | [C4 E4 G4]`,
    ],
  ]
}

function ScorePreview({ song, duration, playing }: { song: Lesson; duration: number; playing: boolean }) {
  const path = useMemo(() => {
    const pitches = song.notes.map((note) => note.midi)
    const low = Math.min(...pitches)
    const high = Math.max(...pitches)
    const gap = Math.min(7, 52 / Math.max(1, high - low))
    const x = (time: number) => (time * 480) / duration
    return song.notes
      .map((note) => {
        const y = 32 + ((high + low) / 2 - note.midi) * gap
        return `M${x(note.start)} ${y}h${Math.max(1, x(note.duration) - 2)}`
      })
      .join(' ')
  }, [song, duration])
  return (
    <div className="score-preview" aria-hidden="true">
      <svg viewBox="0 0 480 64" preserveAspectRatio="none">
        <path stroke="currentColor" strokeWidth="4" d={path} />
      </svg>
      {playing && <i style={{ animationDuration: duration + 's' }} />}
    </div>
  )
}

function CopyText({ text, melody = false }: { text: string; melody?: boolean }) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'manual'>('idle')
  const manual = useRef<HTMLTextAreaElement>(null)
  const label = melody ? '전체 복사' : 'AI용 문법 복사'
  useEffect(() => {
    if (status !== 'copied') return
    const timer = window.setTimeout(() => setStatus('idle'), 2500)
    return () => window.clearTimeout(timer)
  }, [status])
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setStatus('copied')
    } catch {
      setStatus('manual')
      manual.current?.select()
    }
  }
  return (
    <>
      <button
        type="button"
        className={melody ? 'copy-melody' : 'copy-syntax'}
        title={
          melody
            ? '멜로디 텍스트 전체를 복사합니다.'
            : '선택한 요청과 입력 문법을 복사합니다. 곡 제목과 작성 중인 멜로디는 포함되지 않습니다.'
        }
        onClick={copy}
        onBlur={() => {
          if (status === 'copied') setStatus('idle')
        }}
      >
        {status === 'copied' ? <Check size={15} /> : <Copy size={15} />}
        <span aria-live="polite">{status === 'copied' ? '복사했어요' : label}</span>
      </button>
      {status === 'manual' && (
        <div className="manual-syntax">
          <p role="status">자동 복사를 할 수 없어요. 아래 내용을 직접 복사해 주세요.</p>
          <textarea
            ref={manual}
            readOnly
            autoFocus
            aria-label={melody ? '복사할 멜로디 전체' : 'AI용 멜로디 입력 문법'}
            rows={4}
            value={text}
            onFocus={(e) => e.currentTarget.select()}
            onClick={(e) => e.currentTarget.select()}
          />
          <button type="button" onClick={() => setStatus('idle')}>
            닫기
          </button>
        </div>
      )}
    </>
  )
}

function ScoreFields({
  score,
  cue,
  update,
  hum,
}: {
  score: TextScore
  cue?: TextCue
  update: (score: TextScore) => void
  hum: () => void
}) {
  const [request, setRequest] = useState(melodyRequests[0])
  const meter = scoreMeter(score)
  return (
    <>
      <div className="score-options">
        <label>
          빠르기 (BPM)
          <input
            type="number"
            min="20"
            max="300"
            value={score.bpm || ''}
            onChange={(e) => update({ ...score, bpm: Number(e.target.value) })}
          />
        </label>
        <label>
          박자
          <select
            value={meter.label}
            onChange={(e) => {
              const { beats, beatUnit } = textMeters[e.currentTarget.selectedIndex]
              update({ ...score, beats, beatUnit })
            }}
          >
            {textMeters.map(({ label }) => (
              <option key={label}>{label}</option>
            ))}
          </select>
        </label>
        <label>
          기본 길이
          <select
            value={score.division}
            onChange={(e) => update({ ...score, division: Number(e.target.value) })}
          >
            {[2, 4, 8, 16, 32].map((n) => (
              <option key={n} value={n}>
                {n}분음표
              </option>
            ))}
          </select>
        </label>
        {meter.beatUnit !== 4 && (
          <small>
            BPM은 4분음표 기준 · 한 마디는 {meter.beatUnit}분음표 {meter.beats}개
          </small>
        )}
      </div>
      <div className="score-examples">
        <label htmlFor="melody-text">멜로디</label>
        <button type="button" className="hum-open" onClick={hum}>
          <Mic size={15} /> 허밍 채보
        </button>
        {score.text.trim() ? (
          <CopyText key={score.text} text={score.text} melody />
        ) : (
          scoreExamples(meter).map(([label, text]) => (
            <button key={label} onClick={() => update({ ...score, text })}>
              {label} 예시
            </button>
          ))
        )}
      </div>
      <MelodyArea
        cue={cue}
        id="melody-text"
        spellCheck={false}
        rows={5}
        value={score.text}
        placeholder={meter.label === '4/4' ? '도 레 미 도 | 미 파 솔 -\nC4:8 D4:8 E4:4 G4:2' : meter.example}
        onChange={(e) => update({ ...score, text: e.target.value })}
      />
      <div className="score-request">
        <select
          aria-label="AI 요청 유형"
          aria-describedby="request-hint"
          value={request.label}
          onChange={(e) => setRequest(melodyRequests[e.currentTarget.selectedIndex])}
        >
          {melodyRequests.map(({ label }) => (
            <option key={label}>{label}</option>
          ))}
        </select>
        <CopyText
          key={`${request.label}-${score.bpm}-${meter.label}-${score.division}`}
          text={melodyPrompt(score, request)}
        />
        <small id="request-hint">{request.hint}</small>
      </div>
      <details className="score-help">
        <summary>음표 입력 방법</summary>
        <dl>
          <dt>도레미 · C4 D4 E4</dt>
          <dd>한글은 기본 4옥타브, 영문은 옥타브를 붙여요.</dd>
          <dt>파#4 · B♭4</dt>
          <dd>반음 올리기와 내리기</dd>
          <dt>솔:8 · C4:4.@80</dt>
          <dd>8분음표, 점4분음표와 세기 80 (1~127)</dd>
          <dt>쉼 · R:8 · -</dt>
          <dd>쉼표, 8분쉼표, 앞 음 연장</dd>
          <dt>[도 미 솔] · Am7</dt>
          <dd>여러 음을 동시에 치거나 코드로 입력해요.</dd>
          <dt>[도 미] [-도 파]</dt>
          <dd>도는 누른 채 미를 떼고 파만 새로 쳐요.</dd>
          <dt>(도 레 미 도)*2</dt>
          <dd>괄호 안을 두 번 반복해요.</dd>
          <dt>도 레 미 - | 솔</dt>
          <dd>세로줄로 마디를 나눠요. 마디에 음 하나만 쓰면 한 마디 동안 울려요.</dd>
        </dl>
      </details>
    </>
  )
}

export function LessonEditor({
  initial,
  midi,
  studio,
  back,
  save,
  choose,
  transcription,
}: {
  initial: PersonalSong
  midi?: Lesson
  studio: Studio
  back: () => void
  save: (song: PersonalSong) => Promise<void>
  choose: (song: Lesson) => void
  transcription?: {
    update: (name: string, source: TextScore) => void
    later: () => void
    saved: () => void
  }
}) {
  const [name, setName] = useState(initial.name)
  const [source, setSource] = useState(initial.source)
  const updateDraft = transcription?.update
  useEffect(() => {
    if ('text' in source) updateDraft?.(name, source)
  }, [name, source, updateDraft])
  const [humming, setHumming] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, fail] = useState('')
  const [playing, setPlaying] = useState(false)
  const [cue, setCue] = useState<TextCue>()
  const cancel = useRef<(() => void) | undefined>(undefined)
  const result = useMemo(() => {
    if ('file' in source) return { song: midi }
    if (!source.text.trim()) return {}
    try {
      return { song: textPreview(source) }
    } catch (e) {
      return { error: (e as Error).message }
    }
  }, [source, midi])
  const { song } = result
  const duration = song ? lessonDuration(song) : 0
  function stop() {
    cancel.current?.()
    cancel.current = undefined
    setPlaying(false)
  }
  function leaveMidi() {
    if (
      !saving &&
      (name === initial.name || window.confirm('저장하지 않은 변경을 버리고 목록으로 돌아갈까요?'))
    )
      back()
  }
  const dismiss = 'file' in source ? leaveMidi : undefined
  useEffect(() => {
    const hide = () => {
      if (document.hidden) stop()
    }
    document.addEventListener('visibilitychange', hide)
    return () => {
      document.removeEventListener('visibilitychange', hide)
      cancel.current?.()
    }
  }, [])
  function listen() {
    if (!song) return
    if (playing) return stop()
    cancel.current = studio.listenOnce(song, (notes, current) => {
      setCue(current)
      if (!notes) {
        cancel.current = undefined
        setPlaying(false)
      }
    })
    setPlaying(!!cancel.current)
    if (!cancel.current) fail('미리 듣기를 시작할 수 없어요. 녹음을 마치고 다시 시도하세요.')
  }
  async function submit(play: boolean) {
    if (!song || saving) return
    stop()
    const title = name.trim()
    if (!title) return fail('곡 제목을 입력하세요.')
    setSaving(true)
    try {
      await save({ ...initial, name: title, source, updated: Date.now() })
      if (play) choose({ ...song, name: title })
      else if (transcription) transcription.saved()
      else back()
    } catch {
      fail('이 브라우저에 저장하지 못했어요. 저장 공간을 확인하거나 저장 없이 연습하세요.')
      setSaving(false)
    }
  }
  if (humming && 'text' in source)
    return (
      <SongDialog>
        <HummingPanel
          score={source}
          studio={studio}
          back={() => setHumming(false)}
          apply={(text) => {
            setSource({ ...source, text })
            setHumming(false)
          }}
        />
      </SongDialog>
    )
  return (
    <SongDialog close={dismiss}>
      <div className="sheet-head">
        <button
          className="icon"
          aria-label={transcription ? '채보 계속하기' : '목록으로 돌아가기'}
          disabled={saving}
          onClick={dismiss ?? back}
        >
          <ArrowLeft size={20} />
        </button>
        <h2 id="lesson-title">
          {transcription
            ? '채보 마무리'
            : initial.updated
              ? '연습곡 편집'
              : midi
                ? 'MIDI 가져오기'
                : '텍스트로 만들기'}
        </h2>
        {transcription && (
          <button className="draft-later" disabled={saving} onClick={transcription.later}>
            나중에 계속
          </button>
        )}
      </div>
      <fieldset disabled={saving}>
        <label>
          곡 제목
          <input
            type="text"
            maxLength={100}
            placeholder="곡 이름을 입력하세요"
            value={name}
            onChange={(e) => {
              setName(e.target.value)
              fail('')
            }}
          />
        </label>
        {'file' in source ? (
          <div className="midi-summary">
            <Music2 size={18} /> {source.file.name} · 연습 파트 {midi?.parts.length}개
          </div>
        ) : (
          <ScoreFields
            score={source}
            cue={cue}
            hum={() => {
              if (studio.snapshot().take) return fail('녹음을 마친 뒤 허밍 채보를 시작하세요.')
              if (!Number.isInteger(source.bpm) || source.bpm < 20 || source.bpm > 300)
                return fail('빠르기는 20~300 BPM으로 입력하세요.')
              stop()
              fail('')
              setHumming(true)
            }}
            update={(score) => {
              stop()
              fail('')
              setSource(score)
            }}
          />
        )}
        {song && 'text' in source && <ScorePreview song={song} duration={duration} playing={playing} />}
        <div className="score-status" role="status">
          {song ? (
            <span>
              음표 {song.notes.length.toLocaleString()}개 · {Math.ceil(duration)}초
            </span>
          ) : (
            !result.error && <span>멜로디를 입력하거나 예시를 선택하세요.</span>
          )}
          {'text' in source && (
            <small>
              {source.text.length.toLocaleString()} / {textLimit.toLocaleString()}자
            </small>
          )}
        </div>
        {(result.error || error) && <p role="alert">{result.error || error}</p>}
        <div className="buttons">
          <button disabled={!song || !!studio.snapshot().take} onClick={listen}>
            {playing ? (
              <>
                <Square size={14} />
                정지
              </>
            ) : (
              <>
                <Headphones size={16} />
                미리 듣기
              </>
            )}
          </button>
          <button disabled={!song} onClick={() => submit(false)}>
            저장
          </button>
          <button disabled={!song} className="primary" onClick={() => submit(true)}>
            <Play size={14} fill="currentColor" />
            저장 후 연습
          </button>
        </div>
        {song && (midi || error) && (
          <button className="full" onClick={() => choose({ ...song, name: name.trim() || '내 연습곡' })}>
            저장 없이 연습
          </button>
        )}
      </fieldset>
    </SongDialog>
  )
}
