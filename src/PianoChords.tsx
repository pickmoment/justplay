import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { chordName, roots, qualities, type Chord } from './chords'
import { defaultPianoChords, nextChordIndex, pianoPads, progressions, type PianoChord } from './piano'
import { patterns, pianoPattern, startPianoPattern } from './pianoPattern'
import { usePlayMode } from './playModes'
import { FreeTempo } from './LoopStrip'
import { pitch, useTouch, useVoices } from './performance'
import type { PerformProps, StrikeTiming } from './types'

// Give the left hand its own voices, even when the melody plays the same pitch.
export function usePianoChords(props: PerformProps, pedal: boolean, bank: PianoChord[]) {
  const { voices, play, allOff } = useVoices(props)
  const [holding, setHolding] = useState(false)
  const [selected, setSelected] = useState(-1)
  const [pattern, setPattern] = usePlayMode('piano.pattern')
  const [step, setStep] = useState(-1)
  const run = useRef<ReturnType<typeof startPianoPattern> | null>(null)
  const next = nextChordIndex(bank, selected)
  const owner = useRef<string | null>(null)
  const sustain = pedal || holding

  function stopPattern() {
    run.current?.stop()
    run.current = null
    setStep(-1)
  }
  function clear() {
    stopPattern()
    owner.current = null
    setSelected(-1)
    allOff()
  }
  function hit(id: string, index: number, velocity: number) {
    if (props.disabled) return
    stopPattern()
    allOff()
    const accessible = id === 'accessible'
    owner.current = accessible ? null : id
    setSelected(index)
    const notes = bank[index].notes
    if (pattern !== '기본 화음') {
      run.current = startPianoPattern(
        props,
        pattern,
        notes,
        velocity,
        accessible && !holding,
        (index, hits) => {
          allOff()
          setStep(index)
          hits.forEach(({ midi, velocity, off }) =>
            play(String(midi), midi, velocity, undefined, undefined, off),
          )
        },
      )
      return
    }
    const group: StrikeTiming['group'] = {}
    notes.forEach((midi, i) => {
      // A lighter accompaniment leaves room for the melody.
      const v = velocity * (i === 0 ? 0.76 : 0.64) * Math.sqrt(3 / notes.length)
      const release = props.onPlay(midi, v, undefined, { group, offset: 0 })
      play(String(i), midi, v, undefined, accessible && !sustain ? 480 : undefined, release)
    })
  }
  function lift(id: string) {
    // An earlier chord key may be released after a new one has taken over.
    if (owner.current !== id) return
    owner.current = null
    if (!holding) stopPattern()
    if (!sustain) allOff()
  }
  useEffect(() => {
    if (owner.current !== null) return
    if (!holding) stopPattern()
    if (!sustain) allOff()
  }, [holding, sustain])
  useEffect(() => {
    run.current?.setTempo(props.bpm)
  }, [props.bpm])
  useEffect(() => () => run.current?.stop(), [])
  const toggle = () => setHolding((value) => !value)
  const pointer = useTouch(hit, lift, props.disabled)
  const nextButton = (
    <button
      type="button"
      className="next-chord"
      title="누를 때마다 네 코드를 차례로 연주 (2)"
      aria-label={'다음 코드 ' + bank[next].name}
      aria-keyshortcuts="2"
      onPointerDown={(e) => {
        if (e.button !== 0) return
        e.preventDefault()
        e.currentTarget.setPointerCapture(e.pointerId)
        hit('next' + e.pointerId, next, e.shiftKey ? 1 : 0.74)
      }}
      onLostPointerCapture={(e) => lift('next' + e.pointerId)}
      onClick={(e) => {
        if (!e.detail) hit('accessible', next, 0.74)
      }}
    >
      <kbd>2</kbd> 다음 <strong>{bank[next].name}</strong>
    </button>
  )
  // A seventh chord also contains its triad. Prefer the most complete match on playback.
  const sounding = voices.size
    ? bank[selected]
    : bank
        .filter((c) => c.notes.every((n) => props.activeNotes.includes(n)))
        .sort((a, b) => b.notes.length - a.notes.length)[0]
  const holdButton = (
    <button
      className="chord-hold"
      type="button"
      aria-pressed={holding}
      aria-label="코드 유지"
      title="손을 떼어도 다음 코드까지 유지 (G)"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={toggle}
    >
      <i className="ins-led" /> 코드 유지 <kbd>G</kbd>
    </button>
  )
  const panel = (
    <div className="chord-pads" role="group" aria-label="피아노 코드" {...pointer}>
      {bank.map(({ key, chord, name, notes }, index) => {
        const active = sounding === bank[index]
        const label = notes.map(pitch).join(' ')
        return (
          <button
            type="button"
            key={key}
            className={active ? 'ins-lit' : ''}
            data-next={index === next || undefined}
            data-play={index}
            aria-label={name + ' 코드 ' + key}
            title={name + ' · ' + label}
            onClick={(e) => {
              if (!e.detail) hit('accessible', index, 0.74)
            }}
          >
            <kbd>{key}</kbd>
            <strong>
              {roots[chord.root]}
              <wbr />
              {chord.quality}
            </strong>
            <small>{label}</small>
          </button>
        )
      })}
    </div>
  )
  const steps = pianoPattern(pattern, bank[selected]?.notes ?? bank[next].notes)
  const controls = (
    <div className="piano-pattern">
      <div className="layout-switch" role="group" aria-label="코드 반주 방식">
        {patterns.map((name) => (
          <button
            type="button"
            key={name}
            aria-pressed={pattern === name}
            onClick={() => {
              if (pattern === name) return
              clear()
              setPattern(name)
            }}
          >
            {name}
          </button>
        ))}
      </div>
      {pattern !== '기본 화음' && (
        <>
          {props.drumLoop && !props.backingBpm ? (
            <FreeTempo loop={props.drumLoop} />
          ) : (
            <span>{props.bpm} BPM</span>
          )}
          <div className="pattern-steps" aria-hidden="true">
            {steps.map((_, i) => (
              <i key={i} className={i === step ? 'on' : ''} />
            ))}
          </div>
        </>
      )}
      <span className="pattern-tip">
        {pattern === '기본 화음' ? (
          <>
            <kbd>2</kbd> 다음 코드
          </>
        ) : (
          '코드 키를 누르는 동안 반복'
        )}
        <kbd>G</kbd> 코드 유지 <kbd>H</kbd> 반음↑ <kbd>Space</kbd> 페달
      </span>
    </div>
  )
  return { hit, lift, clear, toggle, panel, holdButton, next, nextButton, controls }
}

export function PianoChordEditor({
  oneRow,
  chords,
  apply,
  close,
}: {
  oneRow: boolean
  chords: Chord[]
  apply: (chords: Chord[]) => void
  close: () => void
}) {
  const [draft, setDraft] = useState(chords)
  const [slot, select] = useState(0)
  const pads = pianoPads(oneRow, draft)
  const selected = pads.find((pad) => pad.slot === slot)!
  function update(changes: Partial<Chord>) {
    setDraft(draft.map((chord, i) => (slot === i ? { ...chord, ...changes } : chord)))
  }
  return createPortal(
    <dialog
      ref={(el) => {
        if (el && !el.open) el.showModal()
      }}
      aria-label="피아노 코드 편집"
      onClose={close}
      onKeyDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div className="sheet piano-editor">
        <div className="sheet-head">
          <h2>피아노 코드 편집</h2>
          <button aria-label="닫기" className="icon" onClick={close}>
            <X size={20} />
          </button>
        </div>
        <h3>코드 진행 · {oneRow ? 'Z X C V' : 'A S D F'}</h3>
        <p>숫자 2나 다음 버튼을 누를 때마다 네 코드를 순서대로 연주합니다.</p>
        <div className="piano-presets">
          {progressions.map((preset) => {
            const label = preset.map((c) => chordName(c)).join(' · ')
            return (
              <button
                key={label}
                aria-pressed={preset.every((c, i) => chordName(c) === chordName(draft[i]))}
                onClick={() => {
                  setDraft([...preset, ...draft.slice(4)])
                  select(0)
                }}
              >
                {label}
              </button>
            )
          })}
        </div>
        <h3>바꿀 키 선택</h3>
        <div className="piano-slots">
          {pads.map((pad) => (
            <button key={pad.key} aria-pressed={pad.slot === slot} onClick={() => select(pad.slot)}>
              <kbd>{pad.key}</kbd>
              <strong>{pad.name}</strong>
            </button>
          ))}
        </div>
        <div className="piano-edit-fields">
          <label>
            근음
            <select value={draft[slot].root} onChange={(e) => update({ root: +e.target.value })}>
              {roots.map((name, i) => (
                <option key={name} value={i}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label>
            종류
            <select
              value={draft[slot].quality}
              onChange={(e) => update({ quality: e.target.value as Chord['quality'] })}
            >
              {qualities.map((q) => (
                <option key={q} value={q}>
                  {q || '메이저'}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p>
          <strong>
            {selected.key} 키 · {selected.name}
          </strong>
          　{selected.notes.map(pitch).join(' · ')}
        </p>
        <div className="buttons">
          <button onClick={() => setDraft(defaultPianoChords)}>기본 코드로 복원</button>
          <button className="primary" onClick={() => apply(draft)}>
            적용
          </button>
        </div>
      </div>
    </dialog>,
    document.body,
  )
}
