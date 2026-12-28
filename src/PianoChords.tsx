import { useEffect, useRef, useState } from 'react'
import type { PianoChord } from './piano'
import { pitch, useTouch, useVoices } from './performance'
import type { PerformProps, StrikeTiming } from './types'

// Give the left hand its own voices, even when the melody plays the same pitch.
export function usePianoChords(props: PerformProps, pedal: boolean, bank: PianoChord[]) {
  const { voices, play, allOff } = useVoices(props)
  const [holding, setHolding] = useState(false)
  const [selected, setSelected] = useState(-1)
  const owner = useRef<string | null>(null)
  const sustain = pedal || holding

  function clear() {
    owner.current = null
    allOff()
  }
  function hit(id: string, index: number, velocity: number) {
    if (props.disabled) return
    clear()
    const accessible = id === 'accessible'
    owner.current = accessible ? null : id
    setSelected(index)
    const group: StrikeTiming['group'] = {}
    const notes = bank[index].notes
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
    if (!sustain) allOff()
  }
  useEffect(() => {
    if (!sustain && owner.current === null) allOff()
  }, [sustain])
  const toggle = () => setHolding((value) => !value)
  const pointer = useTouch(hit, lift, props.disabled)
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
      {bank.map(({ key, name, notes }, index) => {
        const active = sounding === bank[index]
        const label = notes.map(pitch).join(' ')
        return (
          <button
            type="button"
            key={key}
            className={active ? 'ins-lit' : ''}
            data-play={index}
            aria-label={name + ' 코드 ' + key}
            title={name + ' · ' + label}
            onClick={(e) => {
              if (!e.detail) hit('accessible', index, 0.74)
            }}
          >
            <kbd>{key}</kbd>
            <strong>{name}</strong>
            <small>{label}</small>
          </button>
        )
      })}
    </div>
  )
  return { hit, lift, clear, toggle, panel, holdButton }
}
