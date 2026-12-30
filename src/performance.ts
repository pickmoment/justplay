import { useRef, useLayoutEffect, useEffect, useState, type PointerEvent as ReactPointerEvent } from 'react'
import type { PerformProps, Release } from './types'
import { holdKeys } from './piano'
export const names = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B']
export const pitch = (midi: number) => names[midi % 12] + (Math.floor(midi / 12) - 1)
const velocity = (e: KeyboardEvent) => (e.shiftKey ? 1 : 0.74)

function keyName({ code, key, location }: KeyboardEvent) {
  // Physical codes preserve the keyboard layout while a Korean IME is active.
  if (/^Key[A-Z]$/.test(code)) return code.slice(3)
  if (/^Digit[0-9]$/.test(code)) return code.slice(5)
  if (!code || code === 'Unidentified') {
    if (key === ' ' || key === 'Space' || key === 'Spacebar') return 'Space'
    if (key === '[') return 'BracketLeft'
    if (key === ']') return 'BracketRight'
    if (key === ',') return 'Comma'
    if (key === '.') return 'Period'
    if (key === '/') return 'Slash'
    if (key === 'Shift') return location === 2 ? 'ShiftRight' : 'ShiftLeft'
    if (key === 'Alt') return location === 2 ? 'AltRight' : 'AltLeft'
    if (key === 'AltGraph') return 'AltRight'
    if (key === '`') return 'Backquote'
    if (key === '-') return 'Minus'
    if (key === '=') return 'Equal'
    if (key === '\\') return 'Backslash'
    if (Object.hasOwn(holdKeys, key)) return key
    return key?.toUpperCase() ?? ''
  }
  return code === 'Semicolon' ? ';' : code === 'Quote' ? "'" : code
}

// Keep physical key ownership across React renders, including changes to the loop.
export function useKeys(
  disabled: boolean,
  down: (key: string, v: number) => boolean,
  up: (key: string) => void,
  reset: () => void,
) {
  const handlers = useRef({ down, up, reset })
  useLayoutEffect(() => {
    handlers.current = { down, up, reset }
  })
  useEffect(() => {
    if (disabled) return
    const pressed = new Set<string>()
    function start(e: KeyboardEvent) {
      const key = keyName(e)
      if (e.defaultPrevented || e.ctrlKey || e.metaKey) return
      if (
        e.altKey &&
        key !== 'AltLeft' &&
        key !== 'AltRight' &&
        !pressed.has('AltLeft') &&
        !pressed.has('AltRight')
      )
        return
      if (
        !key ||
        (e.target instanceof Element &&
          e.target.closest('input:not([type=range]),select,textarea,[contenteditable=true],[role=dialog]'))
      )
        return
      if (pressed.has(key)) {
        e.preventDefault()
        return
      }
      if (e.repeat) return
      if (handlers.current.down(key, velocity(e))) {
        pressed.add(key)
        e.preventDefault()
      }
    }
    function end(e: KeyboardEvent) {
      const key = keyName(e)
      if (pressed.delete(key)) handlers.current.up(key)
    }
    function stop() {
      pressed.clear()
      handlers.current.reset()
    }
    function visibility() {
      if (document.hidden) stop()
    }
    window.addEventListener('keydown', start)
    window.addEventListener('keyup', end)
    window.addEventListener('blur', stop)
    window.addEventListener('justplay:release', stop)
    document.addEventListener('visibilitychange', visibility)
    return () => {
      window.removeEventListener('keydown', start)
      window.removeEventListener('keyup', end)
      window.removeEventListener('blur', stop)
      window.removeEventListener('justplay:release', stop)
      document.removeEventListener('visibilitychange', visibility)
      stop()
    }
  }, [disabled])
}

type Voice = {
  midi: number
  off: Release
  timer?: number
  sustained?: boolean
  pad?: { key: string; label: string }
}
export function useVoices({ onPlay, activeNotes, disabled }: PerformProps) {
  const voices = useRef(new Map<string, Voice>()).current
  const [, refresh] = useState(0)
  function end(id: string, sustain = false) {
    const note = voices.get(id)
    if (!note) return
    if (sustain) {
      note.off.lift?.()
      // A mouse or finger may be reused while its previous pitch still rings.
      voices.delete(id)
      const sustainedId = 'sustain' + note.midi
      end(sustainedId)
      note.sustained = true
      voices.set(sustainedId, note)
      refresh((n) => n + 1)
      return
    }
    clearTimeout(note.timer)
    voices.delete(id)
    note.off()
    refresh((n) => n + 1)
  }
  function allOff(onlySustained = false) {
    voices.forEach((note, id) => {
      if (!onlySustained || note.sustained) end(id)
    })
  }
  function play(
    id: string,
    midi: number,
    v: number,
    style?: string,
    duration?: number,
    scheduledOff?: () => void,
  ) {
    if (disabled) return
    end(id)
    end('sustain' + midi)
    const note: Voice = { midi, off: scheduledOff ?? onPlay(midi, v, style) }
    voices.set(id, note)
    if (duration) note.timer = window.setTimeout(() => end(id), duration)
    refresh((n) => n + 1)
    return note
  }
  function lit(midi: number) {
    if (activeNotes.includes(midi)) return true
    for (const note of voices.values()) if (note.midi === midi) return true
    return false
  }
  return { play, end, allOff, lit, voices }
}

// Capture the pointer on the whole instrument so a slide can cross targets.
type PointerInput = ReactPointerEvent<HTMLDivElement>
export function useTouch(
  hit: (id: string, index: number, v: number, from?: number, e?: PointerInput) => void,
  lift: (id: string) => void,
  disabled: boolean,
) {
  const contacts = useRef(new Map<number, number>()).current
  useEffect(() => {
    if (disabled) contacts.clear()
  }, [disabled, contacts])
  function move(e: PointerInput) {
    if (disabled || !contacts.has(e.pointerId)) return
    const node = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-play]')
    const index = node && e.currentTarget.contains(node) ? Number(node.dataset.play) : -1
    const previous = contacts.get(e.pointerId)!
    if (previous === index) return
    contacts.set(e.pointerId, index)
    const id = 'touch' + e.pointerId
    if (index < 0 || !node) {
      lift(id)
      return
    }
    const box = node.getBoundingClientRect()
    const force =
      e.pointerType === 'pen' && e.pressure > 0
        ? 0.34 + 0.66 * e.pressure
        : 0.99 - (0.56 * (e.clientY - box.top)) / box.height
    hit(id, index, e.shiftKey ? 1 : Math.max(0.35, Math.min(1, force)), previous < 0 ? undefined : previous, e)
  }
  function finish(e: PointerInput) {
    if (contacts.delete(e.pointerId)) lift('touch' + e.pointerId)
  }
  return {
    onPointerDown(e: PointerInput) {
      if (disabled || e.button !== 0) return
      e.preventDefault()
      e.currentTarget.setPointerCapture(e.pointerId)
      contacts.set(e.pointerId, -1)
      move(e)
    },
    onPointerMove: move,
    onLostPointerCapture: finish,
    onPointerCancel: finish,
    onPointerUp: finish,
  }
}
