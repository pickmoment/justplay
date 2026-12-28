import { useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { Keyboard, Piano as PianoIcon, Rows3, Hand } from 'lucide-react'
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
  pianoKey,
  handShifts,
  clampOctave,
  chromaticKeys,
  easyKeys,
  scales,
  scaleKeys,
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
  const { play, end, allOff, lit, voices } = useVoices(props)
  const [fixed, setOctave] = useState(0)
  const [bindings, setBindings] = useState(loadBindings)
  const [keySettings, setKeySettings] = useState(false)
  const [editingChords, setEditingChords] = useState(false)
  const settings = keySettings || editingChords
  const [down, setDown] = useState(false)
  const [up, setUp] = useState(false)
  const [mode, setMode] = useState<'grid' | 'keyboard' | 'duo'>('grid')
  const grid = mode !== 'keyboard'
  const duo = mode === 'duo'
  const [oneRow, setOneRow] = useState(true)
  const [chordSlots, setChordSlots] = useState(loadPianoChords)
  const chordBank = useMemo(() => pianoPads(oneRow, chordSlots), [oneRow, chordSlots])
  const [accidentals, setAccidentals] = useState<Record<string, Modifier>>({})
  const [latched, setLatched] = useState<Accidental>(0)
  const shifts = handShifts(accidentals, latched)
  const activeHands = handShifts(accidentals, 0)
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
  const octave = clampOctave(fixed + Number(up) - Number(down))
  const [easy, setEasy] = useState(false)
  const [scaleIndex, setScaleIndex] = useState(0)
  const [pedal, setPedal] = useState(false)
  const [held, setHeld] = useState(false)
  const bed = useRef<HTMLDivElement>(null)
  const [layout, setLayout] = useState<'wide' | 'single' | 'double'>('wide')
  const compact = layout !== 'wide'
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      setLayout(width >= 560 ? 'wide' : height >= 286 ? 'double' : 'single')
    })
    observer.observe(bed.current!)
    return () => observer.disconnect()
  }, [])
  const rows = !duo
    ? scaleKeys(scaleIndex, octave, shifts)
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
  const midi = (index: number) =>
    grid ? pads[index].midi : base + (easy ? scale.steps[index % size] + 12 * Math.floor(index / size) : index)
  const sustain = pedal || held
  const chords = usePianoChords({ ...props, disabled: !duo || props.disabled || settings }, sustain, chordBank)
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
    if (sustain) end(id, true)
    const voice = play(id, midi(index), v)
    if (grid && voice) voice.pad = { key: keys[index], label: pianoPitch(index) }
  }
  // The finger stays on its original pad even when a new range takes effect.
  function heldPitch(index: number) {
    const { key, midi } = pads[index]
    for (const note of voices.values()) {
      if (note.pad?.key === key && !note.sustained) return note.pad.label
    }
    if (
      props.activeNotes.includes(midi) ||
      [...voices.values()].some((n) => n.midi === midi && (n.sustained || !n.pad))
    )
      return pianoPitch(index)
  }
  function pad(index: number, extraClass = '') {
    const { key, midi: n } = pads[index]
    const sounding = heldPitch(index)
    const label = sounding ?? pianoPitch(index)
    return (
      <button
        key={key}
        type="button"
        className={'scale-pad' + extraClass + (sounding ? ' ins-lit' : '')}
        data-play={index}
        aria-label={label + ' ' + key}
        onClick={(e) => {
          if (!e.detail) play('accessible' + n, n, 0.76, undefined, 360)
        }}
      >
        <kbd>{key}</kbd>
        <span>{label}</span>
      </button>
    )
  }
  const leftSharp = <HandSharp side="G" pressed={!!activeHands[0]} hold={hold} />
  const rightSharp = <HandSharp side="H" pressed={!!activeHands[1]} hold={hold} />
  function hand(line: number, start: number) {
    const pitches = rows[line]
    return (
      <div className="piano-hand">
        {pitches.slice(start, start + 4).map((_, offset) => {
          const col = start + offset
          return pad(line * rowSize + col, col === 0 ? ' tonic' : '')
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
    props.disabled || settings,
    (code, v) => {
      const key = pianoKey(code)
      if (key === 'Space') setHeld(true)
      else if (key === bindings[0]) setDown(true)
      else if (key === bindings[1]) setUp(true)
      else if (key === shortcuts[0] || key === 'BracketLeft') changeOctave(-1)
      else if (key === shortcuts[1] || key === 'BracketRight') changeOctave(1)
      else if (key === shortcuts[2] || key === '/') changeOctave(0)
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
        if (!pedal) allOff(true)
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
  const pointer = useTouch(hit, lift, props.disabled || duo)
  const melodyPointer = useTouch(hit, lift, props.disabled || !duo)
  const split = props.free && layout === 'double'
  const octaveSize = easy ? size : 12
  const count = compact ? octaveSize + 1 : keys.length
  const whites = easy ? count : compact ? 8 : 15
  function row(start: number) {
    let white = 0
    return (
      <div className="ins-bed" key={start}>
        {Array.from({ length: count }, (_, offset) => {
          const index = start + offset
          const key = keys[index] ?? ''
          const n = midi(index)
          const black = !easy && names[n % 12].includes('♯')
          const label = easy ? pitch(n).replace('D♯', 'E♭') : pitch(n)
          const left = black ? white - 0.3 : white++
          return (
            <button
              key={index}
              type="button"
              data-play={index}
              aria-label={label + ' ' + key}
              className={'ins-key ' + (black ? 'ins-black' : 'ins-white') + (lit(n) ? ' ins-lit' : '')}
              style={{ left: (100 * left) / whites + '%', width: (100 * (black ? 0.6 : 1)) / whites + '%' }}
              onClick={(e) => {
                if (!e.detail) play('accessible' + n, n, 0.76, undefined, 360)
              }}
            >
              <kbd>{key}</kbd>
              <span>{black ? names[n % 12] : label}</span>
            </button>
          )
        })}
      </div>
    )
  }
  return (
    <>
      <div className="ins-header piano-head">
        <h2>그랜드 피아노</h2>
        <div className="layout-switch" role="group" aria-label="피아노 배열">
          <button type="button" aria-pressed={mode === 'grid'} onClick={() => switchMode('grid')}>
            <Rows3 size={15} />
            3단 연주
          </button>
          <button type="button" aria-pressed={duo} onClick={() => switchMode('duo')}>
            <Hand size={15} />
            코드 + 멜로디
          </button>
          <button type="button" aria-pressed={!grid} onClick={() => switchMode('keyboard')}>
            <PianoIcon size={15} />
            건반
          </button>
        </div>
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
      </div>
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
      <div className="octave-panel">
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
          {pianoPitch(grid ? numberStart - rowSize : 0)} –{' '}
          {pianoPitch(grid ? rowSize - 1 : split ? octaveSize * 2 : count - 1)}
        </span>
      </div>
      <div
        className={
          'ins-piano ins-body' +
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
                {oneRow && <HandSharp side="H" pressed={!!activeHands[1]} hold={hold} melody />}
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
              {leftSharp}
              {numbers.map((_, i) => pad(numberStart + i))}
              {rightSharp}
            </div>
            {rows.map((_, line) => (
              <div
                className="piano-line"
                role="group"
                aria-label={['높은음', '중간음', '낮은음'][line]}
                key={line}
              >
                {hand(line, 0)}
                <MiddleKeys line={line} changeOctave={changeOctave}>
                  {leftSharp}
                  {rightSharp}
                </MiddleKeys>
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
      {duo ? (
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
const styles = ['핑거', '슬랩', '뮤트']
function Bass(props: PerformProps) {
  const { play, end, lit, allOff } = useVoices(props)
  const [style, setStyle] = useState(0)
  const [muted, setMuted] = useState(false)
  const [position, setPosition] = useState(0)
  const midi = (index: number) => bassOpen[Math.floor(index / 6)] + (index % 6) + position
  const technique = muted || style === 2 ? 'mute' : style === 1 ? 'slap' : undefined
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
            {styles.map((s, i) => (
              <button
                type="button"
                aria-pressed={(muted ? 2 : style) === i}
                key={s}
                onClick={() => setStyle(i)}
              >
                {s}
              </button>
            ))}
          </div>
        </div>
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
    <div className="ins" inert={props.disabled} onContextMenu={(e) => e.preventDefault()}>
      <Surface {...props} />
    </div>
  )
}
