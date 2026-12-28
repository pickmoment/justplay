import { useEffect, useRef, useState } from 'react'
import { Check, Volume2, X } from 'lucide-react'
import { keyboardSound, keyboardSoundGroups, soundProgram, soundStyle } from './keyboardSounds'
import type { Studio } from './studio'

export function NoteSound({ style, change }: { style?: string; change: (style?: string) => void }) {
  return (
    <select
      aria-label="노트 음색"
      value={soundProgram(style)}
      onChange={(e) => change(soundStyle(Number(e.target.value)))}
    >
      {keyboardSoundGroups.map(({ label, sounds }) => (
        <optgroup key={label} label={label}>
          {sounds.map(({ program, name }) => (
            <option value={program} key={program}>
              {name}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  )
}

export function SoundPicker({ studio, close }: { studio: Studio; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const stop = useRef<(() => void) | undefined>(undefined)
  const [draft, set] = useState(studio.snapshot().keyboard)
  const [left, setLeft] = useState(false)
  const [error, fail] = useState(false)
  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal()
    return () => stop.current?.()
  }, [])
  function select(program: number) {
    stop.current?.()
    fail(false)
    set(left ? { ...draft, left: program } : { ...draft, main: program })
    stop.current = studio.previewKeyboard(program, () => fail(true))
  }
  const selected = left ? draft.left : draft.main
  return (
    <dialog
      ref={dialog}
      className="sound-picker"
      aria-label="건반 음색 선택"
      onClose={close}
      onKeyDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div className="sheet">
        <div className="sheet-head">
          <h2>건반 음색</h2>
          <button className="icon" aria-label="닫기" onClick={close}>
            <X size={20} />
          </button>
        </div>
        <div className="sound-hands" role="group" aria-label="음색을 바꿀 손">
          <button aria-pressed={!left} onClick={() => setLeft(false)}>
            기본 · 멜로디<strong>{keyboardSound(draft.main).name}</strong>
          </button>
          <button aria-pressed={left} onClick={() => setLeft(true)}>
            왼손 · 코드
            <strong>{draft.left === undefined ? '기본과 동일' : keyboardSound(draft.left).name}</strong>
          </button>
        </div>
        <p>음색을 누르면 도·미·솔이 들립니다. 미리 듣기는 녹음되지 않습니다.</p>
        {keyboardSoundGroups.map(({ label, sounds }) => (
          <section key={label} aria-label={label}>
            <h3>{label}</h3>
            <div className="sound-list">
              {sounds.map(({ program, name }) => (
                <button key={program} aria-pressed={program === selected} onClick={() => select(program)}>
                  {program === selected ? <Check size={16} /> : <Volume2 size={15} />}
                  {name}
                </button>
              ))}
            </div>
          </section>
        ))}
        {error && <p role="alert">음원을 불러오지 못했습니다. 다시 눌러 주세요.</p>}
        <div className="buttons bottom">
          <button
            disabled={draft.left === undefined}
            onClick={() => {
              stop.current?.()
              fail(false)
              set({ main: draft.main })
            }}
          >
            양손 같은 음색
          </button>
          <button
            className="primary"
            onClick={() => {
              studio.setKeyboard(draft)
              close()
            }}
          >
            적용
          </button>
        </div>
      </div>
    </dialog>
  )
}
