import { useRef, useState, type PointerEvent } from 'react'
import { Minus, Plus, Settings2, X } from 'lucide-react'
import { createPortal } from 'react-dom'
import { type Modifier, type Bindings, defaults, holdKeys, octaves, signed, octaveShortcuts } from './piano'

export function RangeStrip({
  value,
  select,
  shortcuts,
}: {
  value: number
  select: (n: number) => void
  shortcuts: string[]
}) {
  const dragging = useRef<number | null>(null)
  function scrub(e: PointerEvent<HTMLDivElement>) {
    if (dragging.current !== e.pointerId) return
    const rect = e.currentTarget.getBoundingClientRect()
    const i = Math.floor(((e.clientX - rect.left) * octaves.length) / rect.width)
    select(octaves[Math.min(octaves.length - 1, Math.max(0, i))])
  }
  return (
    <div className="range-strip" role="group" aria-label="옥타브 이동">
      <button
        type="button"
        disabled={value <= -3}
        title={`한 옥타브 내리기 (${shortcuts[0]})`}
        aria-label="한 옥타브 내리기"
        onClick={() => select(value - 1)}
      >
        <Minus size={15} />
      </button>
      <div
        className="range-stops"
        onPointerDown={(e) => {
          if (e.button !== 0 || dragging.current !== null) return
          e.preventDefault()
          dragging.current = e.pointerId
          e.currentTarget.setPointerCapture(e.pointerId)
          scrub(e)
        }}
        onPointerMove={scrub}
        onLostPointerCapture={(e) => {
          if (dragging.current === e.pointerId) dragging.current = null
        }}
      >
        {octaves.map((n) => (
          <button
            key={n}
            type="button"
            aria-pressed={n === value}
            aria-label={'옥타브 ' + signed(n)}
            title={n === 0 ? `기본 옥타브 (${shortcuts[2]})` : '옥타브 ' + signed(n)}
            onClick={(e) => {
              if (e.detail === 0) select(n)
            }}
          >
            {signed(n)}
          </button>
        ))}
      </div>
      <button
        type="button"
        disabled={value >= 2}
        title={`한 옥타브 올리기 (${shortcuts[1]})`}
        aria-label="한 옥타브 올리기"
        onClick={() => select(value + 1)}
      >
        <Plus size={15} />
      </button>
    </div>
  )
}

export function HandSharp({
  side,
  pressed,
  hold,
  melody = false,
}: {
  melody?: boolean
  side: 'G' | 'H'
  pressed: boolean
  hold: (id: string, key?: Modifier) => void
}) {
  const hand = melody ? '반음' : side === 'G' ? '오른손' : '왼손'
  const label = (melody ? '멜로디' : hand) + ' 반음 올리기'
  const release = (e: PointerEvent<HTMLButtonElement>) => hold('pointer' + e.pointerId)
  return (
    <button
      className="hand-sharp"
      type="button"
      title={label + ' · 누르는 동안'}
      aria-label={side + ' ' + label}
      aria-pressed={pressed}
      onPointerDown={(e) => {
        e.stopPropagation()
        if (e.button !== 0) return
        e.preventDefault()
        e.currentTarget.setPointerCapture(e.pointerId)
        hold('pointer' + e.pointerId, side)
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
      onClick={(e) => {
        if (!e.detail) hold('toggle' + side, pressed ? undefined : side)
      }}
    >
      <kbd>{side}</kbd>
      <span>{hand} ♯</span>
    </button>
  )
}

export function MiddleKeys({
  line,
  changeOctave,
  children,
}: {
  line: number
  changeOctave: (step: number) => void
  children?: React.ReactNode
}) {
  const [lower, higher, reset] = octaveShortcuts.grid
  return (
    <div className="middle-keys" onPointerDown={(e) => e.stopPropagation()}>
      {line === 0 ? (
        <>
          <button type="button" onClick={() => changeOctave(-1)}>
            <kbd>{lower}</kbd>
            <span>옥타브 −</span>
          </button>
          <button type="button" onClick={() => changeOctave(1)}>
            <kbd>{higher}</kbd>
            <span>옥타브 +</span>
          </button>
        </>
      ) : line === 1 ? (
        children
      ) : (
        <button type="button" onClick={() => changeOctave(0)}>
          <kbd>{reset}</kbd>
          <span>기본 옥타브</span>
        </button>
      )}
    </div>
  )
}

export function KeySettings({
  keys,
  change,
  onOpenChange,
}: {
  keys: Bindings
  change: (keys: Bindings) => void
  onOpenChange: (open: boolean) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [draft, setDraft] = useState<Bindings>(keys)
  return (
    <>
      <button
        className="binding-button"
        type="button"
        title="옥타브 단축키"
        aria-label="옥타브 단축키"
        onClick={() => {
          setDraft(keys)
          onOpenChange(true)
          dialog.current?.showModal()
        }}
      >
        <Settings2 size={17} />
      </button>
      {createPortal(
        <dialog
          ref={dialog}
          onKeyDown={(e) => e.stopPropagation()}
          onClose={() => onOpenChange(false)}
          onClick={(e) => {
            if (e.target === e.currentTarget) dialog.current?.close()
          }}
          aria-label="옥타브 단축키 설정"
        >
          <div className="sheet">
            <div className="sheet-head">
              <h2>옥타브 단축키</h2>
              <button aria-label="닫기" className="icon" onClick={() => dialog.current?.close()}>
                <X size={20} />
              </button>
            </div>
            <p>
              키를 누른 동안 새로 치는 음만 한 옥타브 이동합니다. Alt가 한영 전환에 쓰이면 방향키로 바꿔 보세요.
            </p>
            {['낮게', '높게'].map((name, i) => (
              <label key={name}>
                한 옥타브 {name}
                <select
                  value={draft[i]}
                  onChange={(e) => {
                    const next: Bindings = [...draft]
                    if (next[1 - i] === e.target.value && e.target.value !== 'off') next[1 - i] = next[i]
                    next[i] = e.target.value
                    setDraft(next)
                  }}
                >
                  {Object.entries(holdKeys).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
            ))}
            <p>
              3단 연주에서는 T로 한 옥타브 내리고 Y로 올립니다. B로 기본 옥타브로 돌아옵니다. 숫자 3·4와 8·9·0은
              중간 옥타브의 검은건반입니다. G를 누르는 동안 오른손 음이, H를 누르는 동안 왼손 음이 반음
              올라갑니다. 코드 + 멜로디에서는 옥타브 이동과 H가 멜로디에만 적용되고 G로 코드를 유지합니다. 건반
              배열에서는 쉼표(내리기), 마침표(올리기), 슬래시(기본 옥타브)를 사용하세요.
            </p>
            <div className="buttons">
              <button onClick={() => setDraft(defaults)}>기본 설정</button>
              <button
                className="primary"
                onClick={() => {
                  change(draft)
                  dialog.current?.close()
                }}
              >
                적용
              </button>
            </div>
          </div>
        </dialog>,
        document.body,
      )}
    </>
  )
}
