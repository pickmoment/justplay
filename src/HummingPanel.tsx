import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, Headphones, Mic, Square } from 'lucide-react'
import { captureHum, maxHumSeconds } from './humCapture'
import { maxVoices } from './humSpectrum'
import { humText, humTones, type PitchFrame } from './humming'
import { scoreMeter, textPreview, textLimit, type TextScore } from './lessonText'
import { MelodyArea } from './MelodyArea'
import { pitch } from './performance'
import type { TextCue } from './pianoLesson'
import type { Studio } from './studio'

export function HummingPanel({
  score,
  studio,
  back,
  apply,
}: {
  score: TextScore
  studio: Studio
  back: () => void
  apply: (text: string) => void
}) {
  const [phase, setPhase] = useState<'ready' | 'waiting' | 'listening'>('ready')
  const [sample, setSample] = useState<PitchFrame>({ time: 0, midi: null })
  const [tones, setTones] = useState<ReturnType<typeof humTones>>([])
  const [division, setDivision] = useState<8 | 16>(score.division >= 16 ? 16 : 8)
  const [error, fail] = useState('')
  const [playing, setPlaying] = useState(false)
  const [cue, setCue] = useState<TextCue>()
  const mic = useRef<AbortController | null>(null)
  const frames = useRef<PitchFrame[]>([])
  const preview = useRef<(() => void) | undefined>(undefined)
  const { label, quarters, pulses } = scoreMeter(score)
  const text = useMemo(
    () => humText(tones, score.bpm, quarters, division),
    [tones, score.bpm, quarters, division],
  )
  const original = score.text.trimEnd()
  const appended = original + (original.endsWith('|') ? '\n' : ' |\n') + text
  const beat = Math.floor((sample.time * score.bpm * pulses) / (60 * quarters)) % pulses
  const liveNotes = sample.midi === null ? [] : [sample.midi].flat().map(Math.round).map(pitch)
  const tooLong = text.length > textLimit

  function finish() {
    if (!mic.current) return
    mic.current.abort()
    mic.current = null
    setPhase('ready')
    const notes = humTones(frames.current)
    if (notes.length) setTones(notes)
    else if (frames.current.length) fail('뚜렷한 음을 찾지 못했어요. 마이크 가까이에서 조금 길게 불러 보세요.')
    frames.current = []
  }
  useEffect(() => {
    const hide = () => {
      if (document.hidden) {
        finish()
        preview.current?.()
      }
    }
    document.addEventListener('visibilitychange', hide)
    window.addEventListener('pagehide', finish)
    return () => {
      document.removeEventListener('visibilitychange', hide)
      window.removeEventListener('pagehide', finish)
      mic.current?.abort()
      preview.current?.()
    }
  }, [])

  async function start() {
    preview.current?.()
    fail('')
    setPhase('waiting')
    const controller = new AbortController()
    mic.current = controller
    try {
      await captureHum(
        controller.signal,
        (next) => {
          if (!frames.current.length) {
            studio.drumLoop.stop()
            setPhase('listening')
          }
          frames.current.push(next)
          if (frames.current.length % 4 === 0 || next.time === 0) setSample(next)
        },
        finish,
      )
    } catch (e) {
      if (controller.signal.aborted) return
      finish()
      fail((e as Error).message)
    }
  }

  function listen() {
    if (playing) return preview.current?.()
    const song = textPreview({ ...score, text })
    preview.current = studio.listenOnce(song, (notes, current) => {
      setCue(current)
      if (!notes) setPlaying(false)
    })
    setPlaying(!!preview.current)
    if (!preview.current) fail('미리 듣기를 시작하지 못했어요.')
  }

  return (
    <>
      <div className="sheet-head">
        <button className="icon" aria-label="텍스트 편집으로 돌아가기" onClick={back}>
          <ArrowLeft size={20} />
        </button>
        <h2 id="lesson-title">허밍 채보</h2>
      </div>
      <div className="hum-panel">
        <p>
          허밍하거나 화음을 연주해 보세요. 동시에 최대 {maxVoices}음까지 인식해요. 같은 음을 반복할 때는 잠깐씩
          끊어 주세요.
        </p>
        <div className="hum-meter">
          <span>
            {score.bpm} BPM · {label}박자
          </span>
          <div className="hum-beats" aria-hidden="true">
            {Array.from({ length: pulses }, (_, i) => (
              <i key={i} className={phase === 'listening' && beat === i ? 'current' : ''} />
            ))}
          </div>
          <strong className={phase === 'listening' && liveNotes.length > 2 ? 'hum-chord' : undefined}>
            {phase === 'waiting' && '마이크 연결 중'}
            {phase === 'listening' && (liveNotes.join(' · ') || '듣는 중')}
            {phase === 'ready' && (text ? `음표 ${tones.length}개` : '준비')}
          </strong>
          <span>
            {phase === 'listening'
              ? `${Math.floor(sample.time)}초 / ${maxHumSeconds}초`
              : text
                ? '마이크 꺼짐'
                : `한 번에 최대 ${maxHumSeconds}초`}
          </span>
        </div>
        {phase === 'ready' ? (
          <button className="full hum-start" onClick={start}>
            <Mic size={16} /> {text ? '다시 채보하기' : '마이크 시작'}
          </button>
        ) : (
          <button className="primary full" onClick={finish}>
            <Square size={14} fill="currentColor" /> {phase === 'waiting' ? '취소' : '채보 끝내기'}
          </button>
        )}
        <small>소리는 이 기기에서만 분석하고 원음은 저장하지 않아요.</small>
        {error && <p role="alert">{error}</p>}
        {phase === 'ready' && text && (
          <>
            <label>
              박자 맞추기
              <select
                value={division}
                onChange={(e) => {
                  preview.current?.()
                  setDivision(e.currentTarget.value === '16' ? 16 : 8)
                }}
              >
                <option value="8">8분음표</option>
                <option value="16">16분음표</option>
              </select>
            </label>
            <MelodyArea cue={cue} aria-label="채보 결과" rows={3} value={text} readOnly />
            {/-[A-G]/.test(text) && (
              <small>화음에서 음 앞에 -가 붙으면 그 음은 다시 치지 않고 이어서 연주해요.</small>
            )}
            {tooLong ? (
              <p role="alert">채보 결과가 6,000자를 넘어요. 구간을 짧게 나눠 주세요.</p>
            ) : (
              original && appended.length > textLimit && <p role="alert">이어 붙이면 글자 수 제한을 넘어요.</p>
            )}
            <div className="buttons">
              <button disabled={tooLong} onClick={listen}>
                {playing ? <Square size={14} /> : <Headphones size={16} />}
                {playing ? '정지' : '미리 듣기'}
              </button>
              {original && (
                <button disabled={tooLong} onClick={() => apply(text)}>
                  전체 교체
                </button>
              )}
              <button
                className="primary"
                disabled={tooLong || (!!original && appended.length > textLimit)}
                onClick={() => apply(original ? appended : text)}
              >
                {original ? '뒤에 추가' : '멜로디에 넣기'}
              </button>
            </div>
          </>
        )}
      </div>
    </>
  )
}
