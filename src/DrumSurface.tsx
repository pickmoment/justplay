import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { LoopSwitch, LoopStrip, FreeTempo } from './LoopStrip'
import { Hand, Keyboard, SlidersVertical, X, RotateCcw, VolumeX } from 'lucide-react'
import { createPortal } from 'react-dom'
import type { CSSProperties } from 'react'
import {
  drumNames,
  drumIndex,
  twoHands,
  oneHand,
  drumStrike,
  techniques,
  drumPreferences,
  saveDrumPreferences,
  type DrumVolumes,
} from './drums'
import { useKeys, useTouch, useVoices } from './performance'
import type { PerformProps, StrikeTiming } from './types'
import { missedSteps } from './stepTiming'

function DrumIcon({ midi }: { midi: number }) {
  if (midi === 39) return <Hand size={26} strokeWidth={1.5} />
  return (
    <svg
      aria-hidden="true"
      width="28"
      height="28"
      viewBox="0 0 32 32"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
    >
      {midi === 36 ? (
        <>
          <circle cx="16" cy="16" r="12" />
          <circle cx="16" cy="16" r="8" />
          <path d="M7 24l-3 4m21-4 3 4M16 28v-8" />
          <circle cx="16" cy="18" r="2" />
        </>
      ) : [42, 44, 46, 49, 51, 53].includes(midi) ? (
        <>
          <path d="M16 4v4m0 7v13m-6 0 6-4 6 4" />
          <g transform={midi === 49 ? 'rotate(-15 16 12)' : undefined}>
            <path d="M3 14Q3 12 13 10Q16 6 19 10Q29 12 29 14Q16 17 3 14Z" />
            {[42, 44, 46].includes(midi) && (
              <path d={midi !== 46 ? 'M4 17Q16 20 28 17' : 'M4 21Q16 24 28 21'} />
            )}
            {midi === 53 && <path d="M10 8Q16 0 22 8" />}
            {midi === 44 && <path d="M21 26l7 -5" />}
          </g>
        </>
      ) : (
        <>
          <ellipse cx="16" cy="10" rx="12" ry="4.5" />
          <path
            d={
              [37, 38, 40].includes(midi)
                ? 'M4 10v9c0 6 24 6 24 0v-9M9 14v8m14-8v8m-7-7v8'
                : 'M4 10v12c0 6 24 6 24 0V10M9 14v10m14-10v10m-7-9v11'
            }
          />
          {midi === 37 && <path d="M2 11l22 -6" />}
          {midi === 40 && <path d="M4 9L23 1M1 4l3 1M9 1l-1 2" />}
          {midi === 38 && <path d="M1 2l12 7m18-7L19 9" />}
        </>
      )}
    </svg>
  )
}

type Mix = NonNullable<PerformProps['drumMix']>
const mixOrder = [36, 42, 38, 46, 37, 44, 40, 49, 50, 51, 47, 53, 45, 39]

export function DrumMixer({ mix, close }: { mix: Mix; close: () => void }) {
  const [levels, setLevels] = useState(mix.levels)
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal()
  }, [])
  function apply(next: DrumVolumes) {
    mix.set(next)
    setLevels(next)
  }
  return (
    <dialog
      ref={dialog}
      className="drum-mix"
      aria-label="드럼 믹서"
      onKeyDown={(e) => e.stopPropagation()}
      onClose={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div className="sheet">
        <div className="sheet-head">
          <h2>드럼 믹서</h2>
          <button className="mix-reset" onClick={() => apply({})}>
            <RotateCcw size={14} />
            전체 초기화
          </button>
          <button className="icon" aria-label="닫기" onClick={close}>
            <X size={19} />
          </button>
        </div>
        <p>이름을 눌러 소리를 듣고, 수치를 누르면 100%로 돌아갑니다.</p>
        <div className="mix-channels">
          {mixOrder.map((midi) => {
            const name = drumNames[midi]
            const value = levels[midi] ?? 100
            const set = (level: number) => apply({ ...levels, [midi]: level })
            return (
              <div className="mix-channel" key={midi}>
                <button aria-label={name + ' 미리 듣기'} onClick={() => mix.preview(midi)}>
                  {value === 0 ? <VolumeX size={20} /> : <DrumIcon midi={midi} />}
                  {name}
                </button>
                <input
                  type="range"
                  className="slider"
                  aria-label={name + ' 볼륨'}
                  aria-valuetext={value + '%'}
                  min="0"
                  max="150"
                  value={value}
                  style={{ '--level': (value / 150) * 100 + '%' } as CSSProperties}
                  onChange={(e) => set(+e.target.value)}
                />
                <button
                  className="mix-value"
                  aria-label={name + ' 볼륨 초기화'}
                  title="100%로 초기화"
                  disabled={value === 100}
                  onClick={() => set(100)}
                >
                  {value}%
                </button>
              </div>
            )
          })}
        </div>
        <p>이 브라우저에서 모든 곡의 연주와 WAV에 적용됩니다. MIDI 강약은 유지됩니다.</p>
      </div>
    </dialog>
  )
}

type Run = { timer?: number; upcoming?: number }

function useDrums(props: PerformProps, single: boolean, bpm: number, dynamic: boolean) {
  const pads = single ? oneHand : twoHands
  const { play, end, voices, allOff } = useVoices(props)
  const runs = useRef(new Map<string, Run>()).current
  const accents = useRef(new Set<string>()).current

  function lift(owner: string) {
    accents.delete(owner)
    const run = runs.get(owner)
    if (!run) return
    clearTimeout(run.timer)
    runs.delete(owner)
    if (run.upcoming !== undefined && run.upcoming > props.audioTime()) end(owner)
  }
  function reset() {
    runs.forEach((_, owner) => lift(owner))
    accents.clear()
    allOff()
  }
  useEffect(() => reset, [single, bpm, props.free])

  function hit(owner: string, index: number, v: number) {
    lift(owner)
    const pad = pads[index]
    if (!pad || props.disabled) return
    const group: StrikeTiming['group'] = {}
    function strike(id: string, velocity: number, offset: number, duration = 125) {
      const style = pad.technique === 'flam' && offset ? 'flam:' + (offset * bpm) / 60 : undefined
      const off = props.onPlay(pad.midi, velocity, style, { group, offset })
      const note = play(id, pad.midi, velocity, undefined, duration, off)
      if (note) note.pad = { key: pad.key, label: drumNames[pad.midi] }
    }
    const force = dynamic || v === 1 ? v : 0.8
    const { interval, velocity, grace } = drumStrike(pad, 0, bpm, force)
    if (grace) strike(owner + '-grace', grace.velocity, 0)
    strike(
      grace ? owner + '-flam' : owner,
      velocity,
      grace?.gap ?? 0,
      interval ? Math.min(125, interval * 700) : 125,
    )
    if (!interval || group.start === undefined || owner === 'accessible') return

    const start = group.start
    const take = props.drumLoop?.take
    // A held pad fills exactly one loop. Playback takes over on the next downbeat.
    const limit = props.drumLoop?.recording
      ? props.drumLoop.snapshot().bars * (pad.technique === 'hats' ? 8 : 16)
      : Infinity
    const unaccented = dynamic ? (owner.startsWith('touch') ? v : 0.74) : 0.8
    const run: Run = {}
    runs.set(owner, run)
    let count = 1
    // The audio clock sets the beat. Schedule only one strike ahead so lifts can cancel it.
    function queue() {
      if (runs.get(owner) !== run || take !== props.drumLoop?.take) return
      const elapsed = props.audioTime() - start
      count += missedSteps(elapsed - count * interval, interval, 0.02)
      if (count >= limit) return
      if (count * interval - elapsed <= 0.022) {
        const next = drumStrike(pad, count++, bpm, accents.size ? 1 : unaccented)
        run.upcoming = start + next.offset
        strike(owner, next.velocity, next.offset, Math.min(125, interval * 700))
      }
      run.timer = window.setTimeout(queue, Math.max(4, (count * interval - elapsed - 0.02) * 1000))
    }
    queue()
  }
  useKeys(
    props.disabled,
    (key, v) => {
      const loop = props.drumLoop?.snapshot().synced ? undefined : props.drumLoop
      if (loop && key === 'T') {
        loop.toggleMetro()
        return true
      }
      if (loop?.snapshot().open) {
        if (key === 'B') {
          loop.toggleArm()
          return true
        }
        if (key === 'P') {
          loop.togglePlay()
          return true
        }
        if (key === 'Z') {
          loop.undo()
          return true
        }
      }
      if (key === 'ShiftLeft' || key === 'ShiftRight') {
        accents.add(key)
        return true
      }
      const index = drumIndex(pads, key)
      if (index < 0) return false
      hit(key, index, v)
      return true
    },
    lift,
    reset,
  )
  const pointer = useTouch(hit, lift, props.disabled)
  const lit = new Set([...voices.values()].map((v) => v.pad?.key))
  return { pads, pointer, lit, hit }
}

const noLoop = () => () => {}
export function Drums(props: PerformProps) {
  const [settings, set] = useState(drumPreferences)
  const [mixing, setMixing] = useState(false)
  const [dynamic, setDynamic] = useState(true)
  const { single } = settings
  const loop = props.drumLoop
  const bpm = useSyncExternalStore(loop?.subscribe ?? noLoop, () => loop?.tempo ?? props.bpm)
  const looping = useSyncExternalStore(loop?.subscribe ?? noLoop, () => loop?.snapshot().open ?? false)
  const { pads, pointer, lit, hit } = useDrums(
    { ...props, disabled: props.disabled || mixing },
    single,
    bpm,
    dynamic,
  )
  useEffect(() => {
    if (loop) saveDrumPreferences({ single, bpm: loop.tempo, autoStart: loop.snapshot().autoStart })
  }, [single, loop])
  return (
    <>
      <div className="ins-header drum-head">
        <div className="drum-title">
          <h2>드럼 키트</h2>
          {loop && <LoopSwitch loop={loop} />}
          {props.drumMix && (
            <button
              className="loop-switch"
              aria-haspopup="dialog"
              aria-label="드럼 믹서"
              onClick={() => setMixing(true)}
            >
              <SlidersVertical size={16} />
              믹서
            </button>
          )}
        </div>
        <div className="ins-options">
          <div className="ins-techniques" role="group" aria-label="드럼 배치">
            <button aria-pressed={!single} onClick={() => set({ ...settings, single: false })}>
              양손
            </button>
            <button aria-pressed={single} onClick={() => set({ ...settings, single: true })}>
              한 손
            </button>
          </div>
          {loop && <FreeTempo loop={loop} />}
          <button
            aria-pressed={dynamic}
            onClick={() => setDynamic(!dynamic)}
            title="패드 위쪽을 누르면 강하게, 아래쪽은 약하게"
          >
            <i className="ins-led" />
            강약 조절
          </button>
        </div>
        {props.screenControls}
      </div>
      {loop && <LoopStrip loop={loop} />}
      {mixing &&
        props.drumMix &&
        createPortal(<DrumMixer mix={props.drumMix} close={() => setMixing(false)} />, document.body)}
      <div
        className={'ins-body ins-pads' + (single ? '' : ' drum-duo')}
        onPointerDownCapture={() => {
          if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur()
        }}
        {...pointer}
        role="group"
        aria-label="드럼 패드"
      >
        {pads.map(({ key, midi, technique }, i) => {
          const special = technique && techniques[technique]
          const label = special ? special.label : drumNames[midi]
          const active = lit.has(key) || (!special && props.activeNotes.includes(midi))
          return (
            <button
              key={key}
              data-play={i}
              type="button"
              data-midi={midi}
              aria-label={[label, key, special && special.tip].filter(Boolean).join(' ')}
              className={'ins-pad' + (active ? ' ins-lit' : '')}
              onClick={(e) => {
                if (!e.detail) hit('accessible', i, 0.77)
              }}
            >
              <DrumIcon midi={midi} />
              <span>
                {label}
                {special && <small>{special.tip}</small>}
              </span>
              <kbd>{key}</kbd>
            </button>
          )
        })}
      </div>
      {looping ? (
        <div className="ins-tips loop-tips">
          <Keyboard size={16} />
          <span>
            <kbd>B</kbd> 쌓기 켜기·끄기 <em />
            <kbd>P</kbd> 재생·정지 <em />
            <kbd>Z</kbd> 한 겹 취소 <em />
            <kbd>T</kbd> 메트로놈
          </span>
          <span className="loop-example">
            {single
              ? '첫 박부터 차례로 소리를 얹어 보세요'
              : 'V를 길게 눌러 하이햇을 채운 뒤 D와 F로 비트를 얹어 보세요'}
          </span>
          <span className="loop-touch">쌓기를 끄면 만든 비트에 맞춰 자유롭게 연주할 수 있어요</span>
        </div>
      ) : (
        <div className="ins-tips drum-tips">
          <Keyboard size={16} />
          <span className="drum-guide">
            {!single && (
              <>
                <kbd>V</kbd>를 누른 채 <kbd>D</kbd>와 <kbd>F</kbd>를 번갈아 치세요
                <em />
              </>
            )}
            <kbd>Space</kbd> 킥
            {loop && (
              <>
                <em />
                <kbd>T</kbd> 메트로놈
              </>
            )}
          </span>
          <span className="drum-touch">
            {dynamic
              ? '패드 위쪽은 강하게, 아래쪽은 부드럽게 연주해요'
              : '패드 어디를 눌러도 같은 세기로 연주해요'}
          </span>
          <span className="ins-strong">
            <kbd>Shift</kbd> 강하게
          </span>
        </div>
      )}
    </>
  )
}
