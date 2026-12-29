import { useState } from 'react'
import { patterns } from './pianoPattern'

export const guitarModes = ['스트럼', '원터치', '지판'] as const
export const bassStyles = ['핑거', '슬랩', '뮤트'] as const

// The first option is the default for a new browser or an obsolete saved value.
const choices = {
  'piano.mode': ['grid', 'duo', 'keyboard'],
  'piano.splitHands': [true, false],
  'piano.oneRow': [true, false],
  'piano.easy': [false, true],
  'piano.pattern': patterns,
  'guitar.mode': guitarModes,
  'bass.style': bassStyles,
  'drums.dynamic': [true, false],
} as const

type Setting = keyof typeof choices
type Mode<K extends Setting> = (typeof choices)[K][number]

export function loadPlayMode<K extends Setting>(key: K): Mode<K> {
  const options: readonly Mode<K>[] = choices[key]
  try {
    const saved = JSON.parse(localStorage.getItem('justplay.' + key) ?? 'null')
    return options.find((value) => value === saved) ?? options[0]
  } catch {
    return options[0]
  }
}

export function savePlayMode<K extends Setting>(key: K, value: Mode<K>) {
  try {
    localStorage.setItem('justplay.' + key, JSON.stringify(value))
  } catch {
    // The current session still keeps the selection.
  }
}

export function usePlayMode<K extends Setting>(key: K) {
  const [mode, setMode] = useState(() => loadPlayMode(key))
  function select(value: Mode<K>) {
    setMode(value)
    savePlayMode(key, value)
  }
  return [mode, select] as const
}
