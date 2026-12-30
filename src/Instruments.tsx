import { useEffect, useMemo, useRef, useState } from 'react'
import { Fragment, type ReactNode } from 'react'
import { createPortal, flushSync } from 'react-dom'
import { SoundPicker } from './SoundPicker'
import { keyboardSound, soundStyle } from './keyboardSounds'
import { Keyboard, Piano as PianoIcon, Rows3, Hand, GraduationCap, EyeOff, ChevronDown } from 'lucide-react'
import { usePianoLesson } from './PianoLessonPanel'
import { Transcription } from './TranscriptionPanel'
import { bassStyles, usePlayMode } from './playModes'
import { lessonPitches } from './pianoLesson'
import { Drums } from './DrumSurface'
import { HandSharp, KeySettings, MiddleKeys, RangeStrip } from './PianoControls'
import { PianoChordEditor, usePianoChords } from './PianoChords'
import {
  type Accidental,
  type Modifier,
  blackKeys,
  pianoPads,
  loadPianoChords,
  savePianoChords,
  melodyKeys,
  octaveShortcuts,
  signed,
  pianoKey,
  handShifts,
  clampOctave,
  chromaticKeys,
  easyKeys,
  scales,
  scaleKeys,
  splitScaleKeys,
  loadBindings,
  saveBindings,
  holdKeys,
} from './piano'
import type { PerformProps } from './types'
import './instruments.css'

import { useKeys, useTouch, useVoices, names, pitch } from './performance'
import { Guitar } from './GuitarSurface'
function Tips({ children }: { children: ReactNode }) {
  return (
    <div className="ins-tips">
      <Keyboard size={16} />
      <span>{children}</span>
      <span className="ins-strong">
        <kbd>Shift</kbd> 강하게
      </span>
    </div>
  )
}

function Piano(props: PerformProps) {
  const lesson = usePianoLesson(
    props.free ? props.pianoStudio : undefined,
    props.disabled,
    !!props.endTranscription,
  )
  const [finishing, setFinishing] = useState(false)
  const [choosingSound, chooseSound] = useState(false)
  const sounds = props.pianoStudio?.snapshot().keyboard ?? { main: 0 }
  const soundName = keyboardSound(sounds.main).name
  const soundLabel = sounds.left === undefined ? soundName : keyboardSound(sounds.left).name + ' + ' + soundName
  const guided = lesson.active
  const listening = guided && lesson.preview !== null
  const blocked = props.disabled || lesson.picking || listening || finishing
  const { play, end, allOff, lit, voices } = useVoices({ ...props, disabled: blocked })
  const [fixed, setOctave] = useState(0)
  const [bindings, setBindings] = useState(loadBindings)
  const [keySettings, setKeySettings] = useState(false)
  const [editingChords, setEditingChords] = useState(false)
  const settings = keySettings || editingChords || choosingSound
  const [down, setDown] = useState(false)
  const [up, setUp] = useState(false)
  const [mode, setMode] = usePlayMode('piano.mode')
  const grid = mode !== 'keyboard'
  const duo = mode === 'duo'
  const [separateHands, setSeparateHands] = usePlayMode('piano.splitHands')
  const splitHands = mode === 'grid' && separateHands
  const [oneRow, setOneRow] = usePlayMode('piano.oneRow')
  const [chordSlots, setChordSlots] = useState(loadPianoChords)
  const chordBank = useMemo(() => pianoPads(oneRow, chordSlots), [oneRow, chordSlots])
  const [accidentals, setAccidentals] = useState<Record<string, Modifier>>({})
  const [latched, setLatched] = useState<Accidental>(0)
  const shifts = handShifts(accidentals, latched, duo)
  const activeHands = handShifts(accidentals, 0, duo)
  const shortcuts = grid ? octaveShortcuts.grid : octaveShortcuts.keyboard
  function changeOctave(step: number) {
    setOctave((o) => (step ? clampOctave(o + step) : 0))
  }
  function toggle(value: Accidental) {
    setLatched((current) => (current === value ? 0 : value))
  }
  function hold(id: string, value?: Modifier) {
    // The next note in a chord may arrive in the same input batch as its modifier.
    if (accidentals[id] === value) return
    flushSync(() => {
      const next = { ...accidentals }
      if (value) next[id] = value
      else delete next[id]
      setAccidentals(next)
    })
  }
  const [easyMode, setEasy] = usePlayMode('piano.easy')
  const easy = !grid && easyMode
  const [scaleIndex, setScaleIndex] = useState(0)
  const [pedal, setPedal] = useState(false)
  const [held, setHeld] = useState(false)
  const bed = useRef<HTMLDivElement>(null)
  const [layout, setLayout] = useState<'wide' | 'single' | 'double'>('wide')
  const compact = layout !== 'wide'
  const split = props.free && layout === 'double'
  const octave = clampOctave(fixed + Number(up) - Number(down))
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      setLayout(width >= 560 ? 'wide' : height >= 286 ? 'double' : 'single')
    })
    observer.observe(bed.current!)
    return () => observer.disconnect()
  }, [])
  const gridKeys = splitHands ? splitScaleKeys : scaleKeys
  const rows = !duo
    ? gridKeys(scaleIndex, octave, shifts)
    : oneRow
      ? scaleKeys(scaleIndex, octave, [shifts[1], shifts[1]]).slice(0, 2)
      : melodyKeys(scaleIndex, octave, shifts[1])
  const rowSize = rows[0].length
  const numberStart = rowSize * rows.length
  const numbers = blackKeys(octave)
  const pads = [...rows.flat(), ...numbers]
  const keys = grid ? pads.map((p) => p.key).join('') : easy ? easyKeys : chromaticKeys
  const scale = scales[scaleIndex]
  const size = scale.steps.length
  const base = (easy ? scale.root : 60) + octave * 12
  const octaveSize = easy ? size : 12
  const count = compact ? octaveSize + 1 : keys.length
  const visibleKeys = split ? count + octaveSize : count
  const keyboardMidi = (index: number) =>
    base + (easy ? scale.steps[index % size] + 12 * Math.floor(index / size) : index)
  const lessonNotes = guided
    ? lessonPitches(
        grid ? pads.map((pad) => pad.midi) : Array.from({ length: visibleKeys }, (_, i) => keyboardMidi(i)),
        lesson.preview ?? lesson.pending,
      )
    : undefined
  const midi = (index: number) => lessonNotes?.[index] ?? (grid ? pads[index].midi : keyboardMidi(index))
  function lessonIndex(n: number) {
    // Prefer the start of the right hand when the two hands share their tonic.
    if (splitHands && lessonNotes?.[numberStart - 4] === n) return numberStart - 4
    return lessonNotes?.indexOf(n) ?? -1
  }
  function highlighted(n: number, index: number, notes = lesson.preview ?? lesson.targets) {
    if (!guided || !notes.includes(n)) return false
    // A boundary C has two pads. Mark one so it never looks like a chord.
    return lessonIndex(n) === index
  }
  const sustain = (!guided && pedal) || held
  const chords = usePianoChords(
    {
      ...props,
      disabled: !duo || blocked || settings,
      onPlay: (n, v, _style, timing) =>
        props.onPlay(
          n,
          v,
          soundStyle(sounds.left ?? sounds.main),
          timing && { ...timing, accompaniment: true },
        ),
    },
    sustain,
    chordBank,
  )
  function keySound(index: number) {
    const left = grid
      ? index >= numberStart
        ? index - numberStart < 2
        : index % rowSize < 4
      : index < (compact && !split ? octaveSize / 2 : octaveSize)
    return soundStyle(!duo && left ? (sounds.left ?? sounds.main) : sounds.main)
  }
  function pianoPitch(index: number) {
    const n = midi(index)
    const label = pitch(n)
    if (!grid) return label
    const shift = index >= numberStart ? 0 : shifts[!duo && index % rowSize < 4 ? 0 : 1]
    if (shift === -1 && label.includes('♯')) {
      return names[(n + 1) % 12] + '♭' + (Math.floor(n / 12) - 1)
    }
    return shift === 0 ? label.replace('D♯', 'E♭') : label
  }
  function hit(id: string, index: number, v: number) {
    if (midi(index) < 0 || midi(index) > 127) return
    if (sustain) end(id, true)
    const voice = play(id, midi(index), v, keySound(index))
    if (grid && voice) voice.pad = { key: keys[index], label: pianoPitch(index) }
  }
  // The finger stays on its original pad even when a new range takes effect.
  function heldPitch(index: number) {
    const { key } = pads[index]
    const n = midi(index)
    let sounding = props.activeNotes.includes(n)
    for (const note of voices.values()) {
      if (note.pad?.key === key && !note.sustained) return note.pad.label
      if (note.midi === n && (note.sustained || !note.pad)) sounding = true
    }
    if (sounding) return pianoPitch(index)
  }
  function pad(index: number, extraClass = '') {
    const { key } = pads[index]
    const n = midi(index)
    if (n < 0 || n > 127) return <button key={key} disabled aria-label="음역 밖" />
    const sounding = heldPitch(index)
    const label = guided ? pianoPitch(index) : (sounding ?? pianoPitch(index))
    return (
      <button
        key={key}
        type="button"
        className={
          'scale-pad' + extraClass + (sounding || (listening && highlighted(n, index)) ? ' ins-lit' : '')
        }
        data-target={(!listening && highlighted(n, index)) || undefined}
        data-upcoming={(!listening && highlighted(n, index, lesson.upcoming)) || undefined}
        data-mistake={lesson.mistake === n || undefined}
        data-play={index}
        aria-label={label + ' ' + key}
        onClick={(e) => {
          if (!e.detail) play('accessible' + n, n, 0.76, keySound(index), 360)
        }}
      >
        <span>{label}</span>
        <kbd>{key}</kbd>
      </button>
    )
  }
  const rightSharp = <HandSharp side="G" pressed={!!activeHands[1]} hold={hold} />
  const leftSharp = <HandSharp side="H" pressed={!!activeHands[0]} hold={hold} />
  function hand(line: number, start: number) {
    const pitches = rows[line]
    return (
      <div className="piano-hand">
        {pitches.slice(start, start + 4).map(({ midi }, offset) => {
          const col = start + offset
          const tonic = splitHands ? (midi - shifts[start === 0 ? 0 : 1] - scale.root) % 12 === 0 : col === 0
          return pad(line * rowSize + col, tonic ? ' tonic' : '')
        })}
      </div>
    )
  }
  function lift(id: string) {
    end(id, sustain)
  }
  function reset() {
    allOff()
    chords.clear()
    setHeld(false)
    setDown(false)
    setUp(false)
    setAccidentals({})
  }
  function switchMode(next: typeof mode) {
    if (mode === next) return
    reset()
    setMode(next)
  }
  useKeys(
    blocked || settings,
    (code, v) => {
      const key = pianoKey(code)
      if (guided && key !== 'Space') {
        const backing = duo && (key === 'G' || key === '2' || chordBank.some((pad) => pad.key === key))
        const index = keys.indexOf(key)
        if (!backing && (key.length !== 1 || index < 0 || (!grid && index >= visibleKeys))) return false
      }
      if (key === 'Space') setHeld(true)
      else if (key === bindings[0]) setDown(true)
      else if (key === bindings[1]) setUp(true)
      else if (key === shortcuts[0] || key === 'BracketLeft') changeOctave(-1)
      else if (key === shortcuts[1] || key === 'BracketRight') changeOctave(1)
      else if (key === shortcuts[2]) changeOctave(0)
      else if (duo && key === 'G') chords.toggle()
      else if (duo && key === '2') chords.hit(key, chords.next, v)
      else if (grid && (key === 'G' || key === 'H' || key === '1')) hold(key, key)
      else {
        if (key.length !== 1) return false
        const chord = duo ? chordBank.findIndex((p) => p.key === key) : -1
        if (chord >= 0) {
          chords.hit(key, chord, v)
          return true
        }
        const index = keys.indexOf(key)
        if (index < 0) return false
        hit(key, index, v)
      }
      return true
    },
    (code) => {
      const key = pianoKey(code)
      if (key === 'Space') {
        setHeld(false)
        if (!pedal || guided) allOff(true)
      } else if (key === bindings[0]) setDown(false)
      else if (key === bindings[1]) setUp(false)
      else {
        if (duo) chords.lift(key)
        if (key === 'G' || key === 'H' || key === '1') hold(key)
        lift(key)
      }
    },
    reset,
  )
  const pointer = useTouch(hit, lift, blocked || duo)
  const melodyPointer = useTouch(hit, lift, blocked || !duo)
  const whites = easy ? count : compact ? 8 : 15
  const rangeStart = grid ? numberStart - rowSize + rows.at(-1)!.findIndex((pad) => pad.midi >= 0) : 0
  function row(start: number) {
    let white = 0
    return (
      <div className="ins-bed" key={start}>
        {Array.from({ length: count }, (_, offset) => {
          const index = start + offset
          const key = keys[index] ?? ''
          const n = midi(index)
          const black = !easy && names[n % 12].includes('♯')
          const unavailable = n < 0 || n > 127
          const label = unavailable ? '음역 밖' : easy ? pitch(n).replace('D♯', 'E♭') : pitch(n)
          const left = black ? white - 0.3 : white++
          const showHint = !listening && !(split && index === octaveSize && start === 0)
          return (
            <button
              key={index}
              type="button"
              data-play={index}
              disabled={unavailable}
              aria-label={label + ' ' + key}
              data-target={(showHint && highlighted(n, index)) || undefined}
              data-upcoming={(showHint && highlighted(n, index, lesson.upcoming)) || undefined}
              data-mistake={lesson.mistake === n || undefined}
              className={
                'ins-key ' +
                (black ? 'ins-black' : 'ins-white') +
                (lit(n) || (listening && highlighted(n, index)) ? ' ins-lit' : '')
              }
              style={{ left: (100 * left) / whites + '%', width: (100 * (black ? 0.6 : 1)) / whites + '%' }}
              onClick={(e) => {
                if (!e.detail) play('accessible' + n, n, 0.76, keySound(index), 360)
              }}
            >
              <span>{unavailable ? '' : black ? names[n % 12] : label}</span>
              <kbd>{key}</kbd>
            </button>
          )
        })}
      </div>
    )
  }
  return (
    <>
      <div className="ins-header piano-head">
        <div className="layout-switch" role="group" aria-label="피아노 배열">
          {props.pianoStudio && (
            <button
              className="sound-open"
              aria-label={'건반 음색 선택 · ' + soundLabel}
              title={soundLabel}
              aria-haspopup="dialog"
              disabled={listening}
              onClick={() => {
                props.pianoStudio?.releaseAll()
                chooseSound(true)
              }}
            >
              <span>
                {soundName}
                {sounds.left !== undefined && ' +1'}
              </span>
              <b>음색</b>
              <ChevronDown size={14} />
            </button>
          )}
          <button type="button" aria-pressed={grid && !duo} onClick={() => switchMode('grid')}>
            <Rows3 size={15} />
            3단 연주
          </button>
          <button
            type="button"
            className="duo-switch"
            aria-label="코드 + 멜로디"
            aria-pressed={duo}
            onClick={() => switchMode('duo')}
          >
            <Hand size={15} />
            <span>
              코드<span> + 멜로디</span>
            </span>
          </button>
          <button type="button" aria-pressed={!grid} onClick={() => switchMode('keyboard')}>
            <PianoIcon size={15} />
            건반
          </button>
          {guided && (
            <button
              type="button"
              className="lesson-memory"
              aria-pressed={lesson.memory}
              title="틀렸을 때만 정답 보기"
              onClick={lesson.toggleMemory}
            >
              <EyeOff size={15} />
              암기 모드
            </button>
          )}
          {props.free && props.pianoStudio && !guided && !props.endTranscription && (
            <button type="button" className="lesson-open" aria-haspopup="dialog" onClick={lesson.open}>
              <GraduationCap size={16} />
              따라 치기
            </button>
          )}
        </div>
        {guided ? (
          lesson.tools
        ) : (
          <div className="piano-actions">
            {(grid || easy) && (
              <select
                aria-label={duo ? '멜로디 음계' : '피아노 음계'}
                className="ins-scale"
                value={scaleIndex}
                onChange={(e) => {
                  setScaleIndex(Number(e.currentTarget.value))
                  e.currentTarget.blur()
                }}
              >
                {scales.map(({ name }, i) => (
                  <option value={i} key={name}>
                    {name}
                  </option>
                ))}
              </select>
            )}
            {grid ? (
              <div className="accidental-switch" role="group" aria-label="반음 고정">
                <button
                  type="button"
                  aria-pressed={latched === -1}
                  aria-label="반음 내리기"
                  title={duo ? '멜로디 반음 내리기 고정' : '양손 반음 내리기 고정'}
                  onClick={() => toggle(-1)}
                >
                  <b>♭</b>
                </button>
                <button
                  type="button"
                  aria-pressed={latched === 1}
                  aria-label="반음 올리기"
                  title={
                    duo
                      ? '멜로디 반음 올리기 고정 · H를 누르면 일시 적용'
                      : '양손 반음 올리기 고정 · 숫자 1을 누르면 일시 적용'
                  }
                  onClick={() => toggle(1)}
                >
                  <b>♯</b>
                </button>
              </div>
            ) : (
              <button
                type="button"
                aria-pressed={easy}
                title="선택한 음계에 맞는 음만 연주하기"
                onClick={() => {
                  setEasy(!easy)
                }}
              >
                쉬운 모드
              </button>
            )}
            <button
              type="button"
              aria-pressed={sustain}
              title="음을 길게 유지하기 (스페이스 바)"
              onClick={() => {
                if (pedal && !held) allOff(true)
                setPedal(!pedal)
              }}
            >
              <i className="ins-led" />
              페달
            </button>
            <KeySettings
              keys={bindings}
              change={(keys) => {
                setBindings(keys)
                saveBindings(keys)
              }}
              onOpenChange={setKeySettings}
            />
          </div>
        )}
        {props.screenControls}
      </div>
      {lesson.picker}
      {props.endTranscription && props.pianoStudio && (
        <Transcription
          studio={props.pianoStudio}
          disabled={props.disabled || settings}
          minusBound={bindings.includes('Minus')}
          finishing={finishing}
          setFinishing={setFinishing}
          close={props.endTranscription}
          choose={lesson.change}
        />
      )}
      {choosingSound &&
        props.pianoStudio &&
        createPortal(
          <SoundPicker studio={props.pianoStudio} close={() => chooseSound(false)} />,
          document.body,
        )}
      {editingChords && (
        <PianoChordEditor
          oneRow={oneRow}
          chords={chordSlots}
          close={() => setEditingChords(false)}
          apply={(draft) => {
            setChordSlots(draft)
            savePianoChords(draft)
            setEditingChords(false)
          }}
        />
      )}
      {guided ? (
        lesson.panel((notes) =>
          notes.map((n, i) => {
            const index = lessonIndex(n)
            return (
              <Fragment key={n}>
                {i > 0 && ' + '}
                {index < 0 ? pitch(n) : pianoPitch(index)}
                {index >= 0 && keys[index] && <small> ({keys[index]} 키)</small>}
              </Fragment>
            )
          }),
        )
      ) : (
        <div className="octave-panel">
          {mode === 'grid' && (
            <button
              type="button"
              className="hand-split-toggle"
              aria-pressed={splitHands}
              title="왼손 마지막 음과 오른손 첫 음을 같은 으뜸음으로 연주"
              onClick={() => {
                reset()
                setSeparateHands(!separateHands)
              }}
            >
              양손 분리
            </button>
          )}
          {duo ? (
            <div className="chord-controls">
              <select
                aria-label="코드 배치"
                className="ins-scale"
                value={oneRow ? 'row' : 'hands'}
                onChange={(e) => {
                  reset()
                  setOneRow(e.currentTarget.value === 'row')
                  e.currentTarget.blur()
                }}
              >
                <option value="row">아래줄 코드</option>
                <option value="hands">양손 분리</option>
              </select>
              <button type="button" onClick={() => setEditingChords(true)}>
                코드 편집
              </button>
              {chords.nextButton}
            </div>
          ) : (
            <span>옥타브</span>
          )}
          {duo && <span className="melody-range-label">멜로디 옥타브</span>}
          <RangeStrip value={octave} select={setOctave} shortcuts={shortcuts} />
          <span className="octave-range">
            {pianoPitch(rangeStart)} – {pianoPitch(grid ? rowSize - 1 : split ? octaveSize * 2 : count - 1)}
          </span>
        </div>
      )}
      <div
        className={
          'ins-piano ins-body' +
          (guided ? ' guided' : '') +
          (splitHands ? ' hand-split' : '') +
          (duo
            ? ' piano-rows piano-duo ' + (oneRow ? 'chord-row' : 'chord-split')
            : grid
              ? ' piano-rows'
              : split
                ? ' split'
                : '')
        }
        ref={bed}
        {...(duo ? {} : pointer)}
        role="group"
        aria-label="피아노 건반"
      >
        {duo ? (
          <>
            {!oneRow && (
              <div className="duo-chords">
                <div className="duo-heading">
                  <strong>왼손 코드</strong>
                  {chords.holdButton}
                  {!guided &&
                    [-1, 0, 1].map((n) => {
                      const label = n === 0 ? '멜로디 기본 옥타브' : '멜로디 옥타브 ' + signed(n)
                      return (
                        <button
                          key={n}
                          type="button"
                          className="octave-preset"
                          aria-pressed={octave === n}
                          aria-label={label}
                          title={label}
                          onClick={() => setOctave(n)}
                        >
                          {n === 0 ? '-' : signed(n)}
                        </button>
                      )
                    })}
                </div>
                {chords.panel}
              </div>
            )}
            <div
              className="duo-melody"
              role="group"
              aria-label={oneRow ? '멜로디' : '오른손 멜로디'}
              {...melodyPointer}
            >
              <div className="black-row" role="group" aria-label="멜로디 검은건반">
                {oneRow ? chords.holdButton : <strong>오른손 멜로디</strong>}
                {numbers.map((_, i) => pad(numberStart + i))}
                {oneRow &&
                  (guided ? (
                    <span className="hand-sharp" aria-hidden="true" />
                  ) : (
                    <HandSharp side="H" pressed={!!activeHands[1]} hold={hold} melody />
                  ))}
              </div>
              {rows.map((row, line) => (
                <div className="melody-line" key={line}>
                  {row.map((_, i) =>
                    pad(line * rowSize + i, (oneRow || line === 1) && i === 0 ? ' tonic' : ''),
                  )}
                </div>
              ))}
            </div>
            {oneRow && chords.panel}
          </>
        ) : grid ? (
          <>
            <div className="black-row" role="group" aria-label="중간 옥타브 검은건반">
              {guided ? <span className="hand-sharp" aria-hidden="true" /> : rightSharp}
              {numbers.map((_, i) => pad(numberStart + i))}
              {guided ? <span className="hand-sharp" aria-hidden="true" /> : leftSharp}
            </div>
            {rows.map((_, line) => (
              <div
                className="piano-line"
                role="group"
                aria-label={['높은음', '중간음', '낮은음'][line]}
                key={line}
              >
                {hand(line, 0)}
                {guided ? (
                  <div className="middle-keys" />
                ) : (
                  <MiddleKeys line={line} changeOctave={changeOctave}>
                    {rightSharp}
                    {leftSharp}
                  </MiddleKeys>
                )}
                {hand(line, 4)}
              </div>
            ))}
          </>
        ) : (
          <>
            {split && row(octaveSize)}
            {row(0)}
          </>
        )}
      </div>
      {guided ? (
        <div className="ins-tips lesson-tip">
          {listening
            ? '한 번 듣고 나면 연습하던 곳으로 돌아와요.'
            : lesson.memory
              ? '틀렸을 때만 오답은 빨간색, 정답은 연두색으로 보여요.'
              : '지금은 연두색 건반 · 다음은 하늘색 원'}
        </div>
      ) : duo ? (
        chords.controls
      ) : (
        <Tips>
          <span className="ins-desktop range-tip">
            <span className="octave-tip">
              <kbd>{shortcuts[0]}</kbd>
              <kbd>{shortcuts[1]}</kbd> 옥타브 <kbd>{shortcuts[2]}</kbd> 원위치
            </span>
            {bindings[0] !== 'off' && bindings[1] !== 'off' && (
              <span className="hold-tip">
                <em />
                <kbd>{holdKeys[bindings[0]]}</kbd>
                <kbd>{holdKeys[bindings[1]]}</kbd> 누르는 동안 이동
              </span>
            )}
            {grid && (
              <>
                <em />
                <kbd>G</kbd>
                <kbd>H</kbd> 반음↑
              </>
            )}
            <em />
            <kbd>Space</kbd> 페달
          </span>
          <span className="ins-mobile">옥타브를 누르거나 좌우로 쓸어 이동하세요</span>
        </Tips>
      )}
    </>
  )
}

const bassKeys = '123456QWERTYASDFGHZXCVBN'
const bassOpen = [43, 38, 33, 28]
function Bass(props: PerformProps) {
  const { play, end, lit, allOff } = useVoices(props)
  const [style, setStyle] = usePlayMode('bass.style')
  const [muted, setMuted] = useState(false)
  const [position, setPosition] = useState(0)
  const midi = (index: number) => bassOpen[Math.floor(index / 6)] + (index % 6) + position
  const technique = muted || style === '뮤트' ? 'mute' : style === '슬랩' ? 'slap' : undefined
  const [fret, setFret] = useState(-1)
  const latest = useRef('')
  function hit(id: string, index: number, v: number) {
    allOff()
    latest.current = id
    setFret(index)
    play(id, midi(index), v, technique)
  }
  function lift(id: string) {
    if (id === latest.current) setFret(-1)
    end(id)
  }
  function reset() {
    allOff()
    setFret(-1)
    setMuted(false)
  }
  useKeys(
    props.disabled,
    (key, v) => {
      if (key === 'Space') setMuted(true)
      else {
        const index = bassKeys.indexOf(key)
        if (index < 0) return false
        hit(key, index, v)
      }
      return true
    },
    (key) => {
      if (key === 'Space') setMuted(false)
      else lift(key)
    },
    reset,
  )
  const pointer = useTouch(hit, lift, props.disabled)
  return (
    <>
      <div className="ins-header">
        <h2>일렉트릭 베이스</h2>
        <div className="ins-options">
          <button
            type="button"
            title="프렛 범위 바꾸기"
            onClick={() => {
              reset()
              setPosition(position === 0 ? 6 : 0)
            }}
          >
            {position}–{position + 5} 프렛
          </button>
          <div className="ins-techniques">
            {bassStyles.map((s) => (
              <button
                type="button"
                aria-pressed={(muted ? '뮤트' : style) === s}
                key={s}
                onClick={() => setStyle(s)}
              >
                {s}
              </button>
            ))}
          </div>
        </div>
        {props.screenControls}
      </div>
      <div className="ins-body ins-neck" {...pointer} role="group" aria-label="베이스 지판">
        {Array.from(bassKeys, (key, i) => {
          const n = midi(i)
          const pressed = fret === i || (fret < 0 && lit(n) && (i % 6 !== 5 || i < 6))
          return (
            <button
              type="button"
              data-play={i}
              key={i}
              className={
                'ins-fret' + (pressed ? ' ins-lit' : '') + ((i % 6) + position === 0 ? ' ins-open' : '')
              }
              aria-label={pitch(n) + ' ' + key}
              onClick={(e) => {
                if (!e.detail) {
                  allOff()
                  play('accessible', n, 0.76, technique, 360)
                }
              }}
            >
              <i style={{ height: 2 + Math.floor(i / 6) * 0.8 }} />
              <span>{pitch(n)}</span>
              <kbd>{key}</kbd>
            </button>
          )
        })}
      </div>
      <Tips>
        한 음씩 연주해요. 짧게 눌러 리듬을 만들어 보세요
        <span className="ins-wide">
          <em />
          <kbd>Space</kbd> 뮤트
        </span>
      </Tips>
    </>
  )
}

const surfaces = { piano: Piano, guitar: Guitar, bass: Bass, drums: Drums }
export default function Instruments(props: PerformProps) {
  const Surface = surfaces[props.track]
  return (
    <div
      className="ins"
      inert={props.disabled}
      onContextMenu={(e) => {
        if (!(e.target instanceof HTMLTextAreaElement)) e.preventDefault()
      }}
    >
      <Surface {...props} />
    </div>
  )
}
