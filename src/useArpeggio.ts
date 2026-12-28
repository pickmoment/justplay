import { useLayoutEffect, useRef, useState } from 'react'
import { arpeggio, type GuitarSettings } from './guitar'
import type { PerformProps } from './types'
import { missedSteps } from './stepTiming'

type Run = {
  owner: string
  timer?: number
  pending?: { time: number; off: () => void; commit: () => void }
  queue: () => void
}

export function useArpeggio(
  props: PerformProps,
  settings: GuitarSettings,
  strings: () => number[],
  muted: boolean,
  pluck: (string: number, midi: number, velocity: number, off: () => void) => void,
) {
  const run = useRef<Run | null>(null)
  const live = useRef({ muted, pluck })
  useLayoutEffect(() => {
    live.current = { muted, pluck }
  }, [muted, pluck])
  const step = useRef(0)
  const last = useRef(-Infinity)
  const [playing, setPlaying] = useState(false)
  const interval = 60 / ((props.free ? settings.bpm : props.bpm) * settings.division)

  function clearQueue(current: Run) {
    clearTimeout(current.timer)
    const note = current.pending
    if (note) {
      if (note.time > props.audioTime()) note.off()
      else note.commit()
      current.pending = undefined
    }
  }
  function stop(owner?: string) {
    const current = run.current
    if (owner !== undefined && owner !== current?.owner) return
    if (current) clearQueue(current)
    if (owner === undefined) step.current = 0
    run.current = null
    setPlaying(false)
  }
  function changeChord() {
    const current = run.current
    if (!current) {
      step.current = 0
      return false
    }
    // Replace only the upcoming pluck, preserving the beat during chord changes.
    clearQueue(current)
    current.queue()
    return true
  }
  function start(owner: string, v: number, once = false) {
    if (run.current) return
    if (performance.now() - last.current > Math.max(1500, interval * 3000)) step.current = 0
    const group: { start?: number } = {}
    let count = 0
    const current: Run = { owner, queue }
    run.current = current
    setPlaying(true)

    function play() {
      if (run.current !== current) return
      const notes = strings()
      const pattern = arpeggio(notes, settings.pattern)
      const i = step.current % pattern.length
      const string = pattern[i]
      const midi = notes[string]
      const velocity = v * (i === 0 ? 1 : i % 2 ? 0.78 : 0.9)
      const offset = count * interval
      const off = props.onPlay(midi, velocity, live.current.muted ? 'mute' : undefined, { group, offset })
      const time = (group.start ?? props.audioTime()) + offset
      function commit() {
        current.pending = undefined
        live.current.pluck(string, midi, velocity, off)
        step.current = (i + 1) % pattern.length
        last.current = performance.now()
        count++
      }
      if (!count) {
        commit()
        if (once) stop(owner)
        else queue()
        return
      }
      current.pending = { time, off, commit }
      function sound() {
        // Keep an early timer from replacing a ringing string before its audio frame.
        const remaining = (time - props.audioTime()) * 1000
        if (remaining > 0) {
          current.timer = window.setTimeout(sound, Math.max(4, remaining))
          return
        }
        commit()
        queue()
      }
      sound()
    }
    function queue() {
      if (group.start === undefined) {
        stop()
        return
      }
      const elapsed = props.audioTime() - group.start
      // Avoid bursts of notes if the main thread was suspended.
      const skipped = missedSteps(elapsed - count * interval, interval)
      count += skipped
      step.current += skipped
      const remaining = count * interval - elapsed
      if (remaining <= 0.028) play()
      else current.timer = window.setTimeout(queue, (remaining - 0.024) * 1000)
    }
    play()
  }
  return { playing, start, stop, changeChord }
}
