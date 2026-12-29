import { useRef, useState, type PointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { ArrowDown, ArrowUp, ArrowLeft, ArrowRight, Settings2, Keyboard, Hand, X } from 'lucide-react'
import { pitch, useVoices, useKeys, useTouch } from './performance'
import { type PerformProps } from './types'
import { useStrumming } from './useStrumming'
import { useArpeggio } from './useArpeggio'
import { guitarModes, usePlayMode } from './playModes'
import {
  arpPatterns,
  arpDivisions,
  loadGuitarSettings,
  saveGuitarSettings,
  type GuitarSettings,
  chordLayout,
  strokeKeys,
  loadLeftHand,
  saveLeftHand,
  chordName,
  type Chord,
  type Motion,
  defaultBanks,
  loadBanks,
  saveBanks,
  roots,
  qualities,
  rhythms,
  dynamics,
  accentNames,
  accentPresets,
  beatAccent,
  stringsFor,
  tuning,
  leadKeys,
  leadIndex,
  stringSwitch,
  lastStringOffset,
  moveStrings,
  positions,
} from './guitar'

const motions = [
  ['down', '다운', ArrowDown, 'ArrowDown', '↓'],
  ['up', '업', ArrowUp, 'ArrowUp', '↑'],
  ['bass', '베이스음', ArrowLeft, 'ArrowLeft', '←'],
  ['treble', '고음 3줄', ArrowRight, 'ArrowRight', '→'],
] as const
const pickKeys = ['Y', 'U', 'I', 'O', 'P', 'BracketLeft']
const idOf = (i: number) => 'string' + i
type Finger = { string: number; midi: number; v: number }

function ChordEditor({
  bank,
  preferences,
  projectBpm,
  layout,
  initial,
  apply,
  close,
  initialBank,
}: {
  initialBank: Chord[]
  layout: ReturnType<typeof chordLayout>
  bank: Chord[]
  preferences: GuitarSettings
  projectBpm?: number
  initial: number
  apply: (b: Chord[], settings: GuitarSettings) => void
  close: () => void
}) {
  const [draft, set] = useState(bank)
  const [settings, adjust] = useState(preferences)
  const [tempo, setTempo] = useState(String(preferences.bpm))
  const [slot, select] = useState(initial)
  const chord = draft[slot]
  const levels = settings.beatAccents
  const preset = levels ? accentPresets.findIndex((p) => p.levels.every((n, i) => levels[i] === n)) : -2
  function update(changes: Partial<Chord>) {
    set(draft.map((c, i) => (i === slot ? { ...chord, ...changes } : c)))
  }
  return createPortal(
    <dialog
      ref={(el) => {
        if (el && !el.open) el.showModal()
      }}
      aria-label="기타 연주 설정"
      onClose={close}
      onKeyDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div className="sheet chord-editor">
        <div className="sheet-head">
          <h2>기타 연주 설정</h2>
          <button aria-label="닫기" className="icon" onClick={close}>
            <X size={20} />
          </button>
        </div>
        <h3>스트로크</h3>
        <label>
          자동 스트로크
          <input
            type="checkbox"
            role="switch"
            checked={settings.autoStrum}
            onChange={(e) => adjust({ ...settings, autoStrum: e.target.checked })}
          />
        </label>
        <p>
          {settings.autoStrum
            ? '다운·업 키나 패드를 누르고 있는 동안 선택한 리듬을 반복합니다.'
            : '다운·업 키나 패드를 길게 눌러도 한 번만 칩니다.'}
        </p>
        {projectBpm === undefined ? (
          <label>
            템포 (BPM)
            <input value={tempo} type="number" min="40" max="240" onChange={(e) => setTempo(e.target.value)} />
          </label>
        ) : (
          <p>현재 반주 템포({projectBpm} BPM)를 따릅니다.</p>
        )}
        {settings.autoStrum && (
          <>
            <label>
              스트로크 리듬
              <select
                value={settings.rhythm}
                onChange={(e) => adjust({ ...settings, rhythm: Number(e.target.value) })}
              >
                {rhythms.map(({ name }, i) => (
                  <option key={name} value={i}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <p>{rhythms[settings.rhythm].description}</p>
          </>
        )}
        <label>
          박자별 강약
          <select
            value={preset}
            onChange={(e) =>
              adjust({ ...settings, beatAccents: accentPresets[Number(e.target.value)]?.levels })
            }
          >
            <option value={-2}>리듬 기본</option>
            {accentPresets.map(({ name }, i) => (
              <option key={name} value={i}>
                {name}
              </option>
            ))}
            {preset === -1 && <option value={-1}>직접 설정</option>}
          </select>
        </label>
        {levels && (
          <div className="beat-accents" role="group" aria-label="반 박씩 강약 조절">
            {levels.map((level, i) => {
              const beat = Math.floor(i / 2) + 1
              return (
                <button
                  key={i}
                  type="button"
                  aria-label={beat + '박' + (i % 2 ? ' 엇박' : '') + ' ' + accentNames[level]}
                  onClick={() =>
                    adjust({
                      ...settings,
                      beatAccents: levels.map((n, j) => (i === j ? (n + 1) % accentNames.length : n)),
                    })
                  }
                >
                  <span>{i % 2 ? '&' : beat}</span>
                  <i style={{ height: 5 + level * 7 }} />
                  <b>{accentNames[level]}</b>
                </button>
              )
            })}
          </div>
        )}
        <p>
          {levels
            ? '칸을 누르면 약 → 중 → 강으로 바뀝니다. &는 엇박입니다.'
            : '직접 칠 때는 1·3박을, 자동 연주에서는 선택한 리듬의 강박을 살립니다. 다른 패턴을 고르면 반 박씩 조절할 수 있어요.'}
        </p>
        <label>
          강약 차이
          <select
            value={settings.dynamics}
            onChange={(e) => adjust({ ...settings, dynamics: Number(e.target.value) })}
          >
            {dynamics.map(({ name }, i) => (
              <option key={name} value={i}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <p>
          {settings.autoStrum
            ? '반복 중 Shift를 누르거나 패드를 위로 쓸면 강해집니다.'
            : '반주가 없으면 첫 스트로크가 1박입니다. Shift를 누르거나 패드 위쪽을 치면 강해집니다.'}
        </p>
        <h3>아르페지오</h3>
        <p>L 또는 아르페지오 패드를 길게 누르면 반복합니다.</p>
        <label>
          연주 패턴
          <select
            value={settings.pattern}
            onChange={(e) => adjust({ ...settings, pattern: Number(e.target.value) })}
          >
            {arpPatterns.map((name, i) => (
              <option key={name} value={i}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label>
          음 간격
          <select
            value={settings.division}
            onChange={(e) => adjust({ ...settings, division: Number(e.target.value) })}
          >
            {arpDivisions.map((value, i) => (
              <option key={value} value={value}>
                {['8분음표', '셋잇단음표', '16분음표'][i]}
              </option>
            ))}
          </select>
        </label>
        <h3>코드 편집</h3>
        <p>바꿀 키를 고르고 근음과 코드 종류를 선택하세요. 카포를 끼우기 전 기준입니다.</p>
        <div className="chord-slots">
          {layout.map(({ key, slot: i }) => (
            <button key={i} aria-pressed={slot === i} onClick={() => select(i)}>
              <small>{key}</small>
              {chordName(draft[i])}
            </button>
          ))}
        </div>
        <label>
          근음
          <select value={chord.root} onChange={(e) => update({ root: Number(e.target.value) })}>
            {roots.map((r, i) => (
              <option key={i} value={i}>
                {r}
              </option>
            ))}
          </select>
        </label>
        <label>
          코드 종류
          <select
            value={chord.quality}
            onChange={(e) => update({ quality: e.target.value as Chord['quality'] })}
          >
            {qualities.map((q) => (
              <option value={q} key={q}>
                {q || '메이저'}
              </option>
            ))}
          </select>
        </label>
        <div className="buttons">
          <button onClick={() => set(initialBank)}>기본 코드</button>
          <button
            className="primary"
            onClick={() =>
              apply(draft, {
                ...settings,
                bpm: Math.min(240, Math.max(40, Math.round(Number(tempo) || preferences.bpm))),
              })
            }
          >
            적용
          </button>
        </div>
      </div>
    </dialog>,
    document.body,
  )
}

export function Guitar(props: PerformProps) {
  const [mode, setMode] = usePlayMode('guitar.mode')
  const solo = mode === '지판'
  const [banks, setBanks] = useState(loadBanks)
  const [preferences, setPreferences] = useState(loadGuitarSettings)
  const [leftHand, setLeftHand] = useState(loadLeftHand)
  const layout = chordLayout(leftHand)
  const [downKey, upKey] = strokeKeys(leftHand)
  const [bank, setBank] = useState(0)
  const [editing, edit] = useState(false)
  const [capo, setCapo] = useState(0)
  const [spread, setSpread] = useState(14)
  const [mute, setMute] = useState(false)
  const [palm, setPalm] = useState(false)
  const [cut, setCut] = useState<number | null>(null)
  const [slot, setSlot] = useState(0)
  const selected = useRef(0)
  const [position, setPosition] = useState(0)
  const [stringOffset, setStringOffset] = useState(0)
  const { play, voices, end, allOff } = useVoices(props)
  const plucked = useRef(new WeakSet<NonNullable<ReturnType<typeof play>>>()).current
  const fingers = useRef(new Map<string, Finger>()).current
  const [attacks, mark] = useState<number[]>([0, 0, 0, 0, 0, 0])
  const chords = banks[bank]
  const strings = stringsFor(chords[slot], capo)
  const muted = mute || palm || cut !== null
  const currentStrings = () => stringsFor(chords[selected.current], capo)
  const synced = props.backingBpm ? { ...preferences, bpm: props.backingBpm } : preferences
  const arpeggiator = useArpeggio(props, synced, currentStrings, muted, pluck)
  const strumming = useStrumming(props, synced, currentStrings, spread, muted, strike, damp)
  const { motion, holding, pulse } = strumming
  const rhythm = rhythms[preferences.rhythm]
  const repeatText = holding && (
    <span className="stroke-pattern">
      {rhythm.name} · {props.free ? synced.bpm : props.bpm} BPM
      {[...rhythm.directions].map((d, i) => (
        <b
          key={i}
          className={pulse.index % rhythm.directions.length === i ? 'current' : ''}
          style={{
            opacity:
              pulse.index % rhythm.directions.length === i
                ? 1
                : 0.25 +
                  beatAccent(preferences.beatAccents, pulse.startBeat + rhythm.beats[i], rhythm.accents[i]) *
                    0.75,
          }}
        >
          {rhythm.touches[i] === 'mute'
            ? '×'
            : rhythm.touches[i] === 'bass' || rhythm.touches[i] === 'alternate'
              ? '♩'
              : (d === 'D') === (holding === 'down')
                ? '↓'
                : '↑'}
        </b>
      ))}
    </span>
  )
  const disabled = props.disabled || editing
  function stop() {
    arpeggiator.stop()
    strumming.stop()
    fingers.clear()
    setCut(null)
    allOff()
  }
  function strike(i: number, n: number, v: number, style?: string, off?: () => void, duration?: number) {
    if (n < 0) return
    const voice = play(
      idOf(i),
      n,
      v,
      muted ? 'mute' : style,
      muted ? Math.min(125, duration ?? 125) : solo ? undefined : (duration ?? 3950),
      off,
    )
    mark((prev) => prev.map((a, k) => (k === i ? a + 1 : a)))
    return voice
  }
  function pluck(i: number, n: number, v: number, off?: () => void) {
    const voice = strike(i, n, v, undefined, off)
    if (voice) plucked.add(voice)
  }
  function damp(notes: number[], keepPlucked = false) {
    notes.forEach((n, j) => {
      const voice = voices.get(idOf(j))
      if (voice && voice.midi !== n && !(keepPlucked && plucked.has(voice))) end(idOf(j))
    })
  }
  function choose(i: number, v: number) {
    const changed = selected.current !== i
    selected.current = i
    const picking = changed ? arpeggiator.changeChord() : arpeggiator.playing
    const repeating = changed ? strumming.changeChord() : !!holding
    // A chord selection between individual plucks should let each string ring
    // until it decays or is played again, even after the arpeggio pad is released.
    if (!repeating && !picking) damp(currentStrings(), mode === '스트럼')
    setSlot(i)
    if (mode === '원터치' && !picking && !repeating) strum('down', v)
  }
  function strum(which: Motion, v: number, owner?: string) {
    arpeggiator.stop()
    strumming.start(which, v, owner)
  }
  function pick(i: number, v: number) {
    const n = stringsFor(chords[selected.current], capo)[i]
    if (n < 0) return
    arpeggiator.stop()
    strumming.stop()
    pluck(i, n, v)
  }
  // One vibrating note per string. Releasing the highest fret reveals a
  // lower finger that is still holding the same string.
  function highest(string: number) {
    let best: Finger | undefined
    for (const f of fingers.values()) if (f.string === string && (!best || f.midi > best.midi)) best = f
    return best
  }
  function lift(id: string) {
    const f = fingers.get(id)
    if (!f) return
    fingers.delete(id)
    const next = highest(f.string)
    if (!next) end(idOf(f.string))
    else if (next.midi < f.midi) strike(next.string, next.midi, next.v * 0.85, 'legato')
  }
  function fret(id: string, index: number, v: number) {
    const string = 5 - Math.floor(index / 8)
    const midi = tuning[string] + positions[position] + (index % 8)
    const old = fingers.get(id)
    if (old && old.string !== string) lift(id)
    const prev = highest(string)
    fingers.set(id, { string, midi, v })
    const top = highest(string)!
    if (top.midi !== midi) {
      if (prev?.midi !== top.midi) strike(string, top.midi, top.v * 0.85, 'legato')
      return
    }
    const slide = old?.string === string
    strike(string, midi, v, slide ? 'slide:' + String(old.midi - midi) : prev ? 'legato' : undefined)
  }
  const shifts = useRef(new Set<string>()).current
  useKeys(
    disabled,
    (key, v) => {
      if (key === 'ShiftLeft' || key === 'ShiftRight') {
        shifts.add(key)
        strumming.accent(true)
        return true
      }
      if (shifts.size) v = 1
      if (key === 'Space') {
        stop()
        setPalm(true)
        return true
      }
      if (solo) {
        if (key === 'T' || key === 'BracketLeft') setPosition((i) => Math.max(0, i - 1))
        else if (key === 'Y' || key === 'BracketRight')
          setPosition((i) => Math.min(positions.length - 1, i + 1))
        else if (key === 'B') setPosition(0)
        else if (key === 'G' || key === 'H' || key === stringSwitch)
          setStringOffset((offset) => moveStrings(offset, key))
        else {
          const index = leadIndex(key, stringOffset)
          if (index < 0) return false
          fret(key, index, v)
        }
        return true
      }
      const chord = layout.find((binding) => binding.key === key)
      const which = motions.find((m) => m[3] === key)?.[0]
      if (chord) choose(chord.slot, v)
      else if (key === 'L') {
        strumming.stop()
        arpeggiator.start('key', v)
      } else if (which) strum(which, v, key)
      else if (key === downKey || key === upKey) strum(key === downKey ? 'down' : 'up', v, key)
      else if (/^[1-6]$/.test(key)) pick(6 - Number(key), v)
      else if (pickKeys.includes(key)) pick(pickKeys.indexOf(key), v)
      else return false
      return true
    },
    (key) => {
      if (shifts.delete(key)) {
        strumming.accent(shifts.size > 0)
        return
      }
      strumming.release(key)
      if (key === 'Space') setPalm(false)
      else if (!solo && key === 'L') arpeggiator.stop('key')
      else lift(key)
    },
    () => {
      shifts.clear()
      stop()
      setPalm(false)
    },
  )

  const sweeps = useRef(new Map<string, number>()).current
  const pointer = useTouch(
    (id, index, v, from, e) => {
      if (solo) {
        fret(id, index, v)
        return
      }
      const now = e!.timeStamp
      const previous = sweeps.get(id)
      sweeps.set(id, now)
      if (from == null || previous === undefined) {
        pick(index, v)
        return
      }
      const step = from > index ? -1 : 1
      const ms = (now - previous) / Math.abs(index - from)
      const force = e!.shiftKey ? 1 : Math.min(0.99, 0.48 + 12 / Math.max(1, ms))
      for (let i = from + step; i !== index + step; i += step) pick(i, force)
    },
    (id) => {
      sweeps.delete(id)
      lift(id)
    },
    disabled,
  )
  function releaseStroke(e: PointerEvent<HTMLButtonElement>) {
    strumming.release('touch' + e.pointerId)
  }
  function strokeForce(e: PointerEvent<HTMLButtonElement>) {
    if (e.shiftKey) return 1
    const box = e.currentTarget.getBoundingClientRect()
    const position = (e.clientY - box.top) / box.height
    return Math.max(0.24, Math.min(1, 1 - 0.55 * position))
  }
  function trigger(action: (v: number, owner?: string) => void, hold = false) {
    return {
      onPointerDown(e: PointerEvent<HTMLButtonElement>) {
        if (e.button !== 0) return
        e.preventDefault()
        if (hold) e.currentTarget.setPointerCapture(e.pointerId)
        action(strokeForce(e), hold ? 'touch' + e.pointerId : undefined)
      },
      ...(hold
        ? {
            onPointerMove(e: PointerEvent<HTMLButtonElement>) {
              if (e.currentTarget.hasPointerCapture(e.pointerId))
                strumming.pressure('touch' + e.pointerId, strokeForce(e))
            },
            onPointerUp: releaseStroke,
            onPointerCancel: releaseStroke,
            onLostPointerCapture: releaseStroke,
          }
        : {}),
      onClick(e: { detail: number }) {
        if (e.detail === 0) action(0.77)
      },
    }
  }
  const isOn = (i: number, n: number) => voices.get(idOf(i))?.midi === n || props.activeNotes.includes(n)
  return (
    <>
      <div className="ins-header guitar-head">
        <h2>어쿠스틱 기타</h2>
        <div className="layout-switch" role="group" aria-label="기타 연주 방식">
          {guitarModes.map((m) => (
            <button
              key={m}
              aria-pressed={mode === m}
              onClick={() => {
                stop()
                setMode(m)
              }}
            >
              {m}
            </button>
          ))}
        </div>
        {!solo && (
          <button
            className="chord-hand"
            type="button"
            aria-pressed={leftHand}
            aria-label="왼손 코드 모드"
            title="왼손으로 코드 선택 (Q W E R · A S D F · Z X C V)"
            onClick={() => {
              setLeftHand(!leftHand)
              saveLeftHand(!leftHand)
            }}
          >
            <Hand size={16} aria-hidden="true" /> 왼손
          </button>
        )}
        <div className="ins-options">
          {solo ? (
            <>
              <select
                className="ins-scale string-range"
                aria-label="키보드 줄 전환"
                aria-keyshortcuts={'G H ' + stringSwitch}
                title="G로 위로 한 줄, H로 아래로 한 줄, 5로 양 끝 전환"
                value={stringOffset}
                onChange={(e) => {
                  setStringOffset(Number(e.target.value))
                  e.currentTarget.blur()
                }}
              >
                {Array.from({ length: lastStringOffset + 1 }, (_, i) => (
                  <option key={i} value={i}>
                    {i + 1}–{i + leadKeys.length}번 줄
                  </option>
                ))}
              </select>
              <select
                className="ins-scale"
                aria-label="프렛 위치"
                title="T · Y 또는 [ · ]로 이동, B로 개방현 복귀"
                value={position}
                onChange={(e) => {
                  setPosition(Number(e.target.value))
                  e.currentTarget.blur()
                }}
              >
                {positions.map((n, i) => (
                  <option value={i} key={n}>
                    {n}–{n + 7} 프렛
                  </option>
                ))}
              </select>
            </>
          ) : (
            <>
              <button
                aria-pressed={bank === 1}
                onClick={() => {
                  stop()
                  setBank(1 - bank)
                }}
                title="세븐스 코드 모음"
              >
                7th
              </button>
              <button
                className="edit-chords"
                aria-label="기타 연주 설정"
                title="자동 스트로크와 강약 · 아르페지오 · 코드 편집"
                onClick={() => edit(true)}
              >
                <Settings2 size={16} />
                <span>연주 설정</span>
              </button>
              <select
                aria-label="카포"
                className="ins-scale"
                value={capo}
                onChange={(e) => {
                  stop()
                  setCapo(Number(e.target.value))
                  e.currentTarget.blur()
                }}
              >
                {Array.from({ length: 8 }, (_, n) => (
                  <option value={n} key={n}>
                    카포 {n}
                  </option>
                ))}
              </select>
              <select
                aria-label="스트로크 속도"
                className="ins-scale"
                value={spread}
                onChange={(e) => {
                  setSpread(Number(e.target.value))
                  e.currentTarget.blur()
                }}
              >
                <option value={7}>빠르게</option>
                <option value={14}>보통</option>
                <option value={34}>느리게</option>
              </select>
            </>
          )}
          <button
            aria-pressed={muted}
            onClick={() => {
              stop()
              setMute(!mute)
            }}
          >
            <i className="ins-led" />팜 뮤트
          </button>
        </div>
        {props.screenControls}
      </div>
      {solo ? (
        <div className="ins-body solo-board" {...pointer} role="group" aria-label="기타 지판">
          <div className="fret-labels">
            <span>줄</span>
            {Array.from({ length: 8 }, (_, i) => (
              <span key={i}>{i + positions[position] || '개방'}</span>
            ))}
          </div>
          {Array.from({ length: 6 }, (_, row) => (
            <div className="solo-row" key={row}>
              <b>{row + 1}</b>
              {Array.from({ length: 8 }, (_, col) => {
                const i = 5 - row
                const n = tuning[i] + positions[position] + col
                const key = leadKeys[row - stringOffset]?.[col]
                return (
                  <button
                    key={col}
                    data-play={row * 8 + col}
                    className={isOn(i, n) ? 'ins-lit' : ''}
                    aria-label={row + 1 + '번 줄 ' + pitch(n) + (key ? ' ' + key : '')}
                    onClick={(e) => {
                      if (!e.detail) play(idOf(i), n, 0.75, muted ? 'mute' : undefined, 450)
                    }}
                  >
                    {key && <kbd>{key}</kbd>}
                    <span>{pitch(n)}</span>
                  </button>
                )
              })}
            </div>
          ))}
        </div>
      ) : (
        <div className={'ins-body rhythm-board' + (leftHand ? ' left-hand' : '')}>
          <div className="ins-chords" role="group" aria-label="기타 코드">
            {layout.map(({ key, slot: i }) => (
              <button key={i} aria-pressed={slot === i} {...trigger((v) => choose(i, v))}>
                <kbd>{key}</kbd>
                <strong>{chordName(chords[i], capo)}</strong>
              </button>
            ))}
          </div>
          <div className="ins-strings" {...pointer} role="group" aria-label="기타 줄">
            {strings.map((n, i) => (
              <button
                key={i}
                data-play={i}
                className={'ins-string' + (isOn(i, n) ? ' ins-lit' : '') + (n < 0 ? ' silent' : '')}
                aria-label={6 - i + '번 줄 ' + (n < 0 ? '뮤트' : pitch(n))}
                onClick={(e) => {
                  if (!e.detail) pick(i, 0.75)
                }}
              >
                <kbd>{6 - i}</kbd>
                <span className="pick-key">{i === 5 ? '[' : pickKeys[i]}</span>
                <i key={attacks[i]} style={{ height: 3.6 - i * 0.49 }} />
                <b>{n < 0 ? '×' : pitch(n)}</b>
              </button>
            ))}
          </div>
          <div className="strokes">
            {motions.map(([id, label, Icon, , hint]) => (
              <button
                key={id}
                className={[motion === id ? 'hit' : '', holding === id ? 'held' : ''].join(' ')}
                aria-label={label}
                title={
                  preferences.autoStrum && (id === 'down' || id === 'up')
                    ? label + ' · 누르고 있으면 ' + rhythms[preferences.rhythm].name + ' 반복'
                    : label
                }
                {...trigger(
                  (v, owner) => strum(id, v, owner),
                  preferences.autoStrum && (id === 'down' || id === 'up'),
                )}
              >
                <Icon size={20} />
                {label}
                <kbd>{hint}</kbd>
              </button>
            ))}
            <button
              className={'arp-pad' + (arpeggiator.playing ? ' hit' : '')}
              aria-label="아르페지오"
              title="한 음씩 연주 · 누르고 있으면 반복 (L)"
              onPointerDown={(e) => {
                if (e.button !== 0) return
                e.preventDefault()
                e.currentTarget.setPointerCapture(e.pointerId)
                strumming.stop()
                const box = e.currentTarget.getBoundingClientRect()
                arpeggiator.start(
                  'touch' + e.pointerId,
                  e.shiftKey ? 1 : 0.99 - 0.44 * ((e.clientY - box.top) / box.height),
                )
              }}
              onPointerUp={(e) => arpeggiator.stop('touch' + e.pointerId)}
              onPointerCancel={(e) => arpeggiator.stop('touch' + e.pointerId)}
              onLostPointerCapture={(e) => arpeggiator.stop('touch' + e.pointerId)}
              onClick={(e) => {
                if (!e.detail) {
                  strumming.stop()
                  arpeggiator.start('once', 0.77, true)
                }
              }}
            >
              <span>
                아르페지오 <kbd>L</kbd>
              </span>
              <small>{props.free ? synced.bpm : props.bpm} BPM</small>
            </button>
            <button
              className={palm || cut !== null ? 'hit' : ''}
              aria-label="컷"
              title="소리 끊기 · 누르고 있는 동안 팜 뮤트 (Space)"
              onPointerDown={(e) => {
                if (e.button !== 0 || cut !== null) return
                e.preventDefault()
                e.currentTarget.setPointerCapture(e.pointerId)
                stop()
                setCut(e.pointerId)
              }}
              onLostPointerCapture={(e) => {
                if (cut === e.pointerId) setCut(null)
              }}
              onClick={(e) => {
                if (!e.detail) stop()
              }}
            >
              <Hand size={20} />컷
            </button>
          </div>
        </div>
      )}
      <div className="ins-tips guitar-tips">
        <Keyboard size={16} />
        <span className="ins-desktop">
          {holding ? (
            repeatText
          ) : arpeggiator.playing ? (
            <>아르페지오 · {arpPatterns[preferences.pattern]} · 코드를 바꿔도 리듬이 이어집니다</>
          ) : solo ? (
            <>
              <kbd>F</kbd>
              <kbd>J</kbd> 양손 검지 <em />
              <kbd>G</kbd> 위로 <kbd>H</kbd> 아래로 <kbd>{stringSwitch}</kbd> 양 끝 전환 <em />
              <kbd>T</kbd>
              <kbd>Y</kbd> 프렛 이동 <kbd>B</kbd> 처음으로
            </>
          ) : (
            <>
              {mode === '원터치' ? '코드를 누르면 바로 연주합니다' : '코드를 고르고 ↓ ↑로 연주하세요'}
              <em />
              <kbd>{downKey}</kbd>
              <kbd>{upKey}</kbd> 다운·업{preferences.autoStrum && ' · 길게 눌러 반복'} <em />
              <kbd>1–6</kbd> 줄 피킹
            </>
          )}
        </span>
        <span className="ins-mobile">
          {holding
            ? repeatText
            : arpeggiator.playing
              ? '코드를 바꿔도 아르페지오가 이어집니다'
              : solo
                ? '같은 줄을 옆으로 밀어 음을 연결하세요'
                : mode === '원터치'
                  ? '코드를 누르면 바로 연주합니다'
                  : preferences.autoStrum
                    ? '줄을 쓸거나 다운·업을 길게 눌러 반복하세요'
                    : '줄을 쓸거나 다운·업을 눌러 한 번씩 연주하세요'}
        </span>
        <span className="ins-strong">
          <kbd>Space</kbd> 팜 뮤트 <em />
          <kbd>Shift</kbd> 강하게
        </span>
      </div>
      {editing && (
        <ChordEditor
          preferences={preferences}
          projectBpm={props.free ? props.backingBpm : props.bpm}
          layout={layout}
          initial={slot}
          bank={chords}
          initialBank={defaultBanks[bank]}
          close={() => edit(false)}
          apply={(value, settings) => {
            setPreferences(settings)
            saveGuitarSettings(settings)
            const next = banks.map((b, i) => (i === bank ? value : b))
            setBanks(next)
            saveBanks(next)
            edit(false)
          }}
        />
      )}
    </>
  )
}
