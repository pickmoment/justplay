import { useLayoutEffect, useRef, useState } from 'react'
import {
  beatAccent,
  dynamics,
  rhythmStep,
  stroke,
  type GuitarSettings,
  type Motion,
  type RhythmStep,
} from './guitar'
import type { PerformProps, StrikeTiming } from './types'

type StrumRun = {
  owner: string
  velocity: number
  timer?: number
  upcoming?: number
  queue: () => void
}

export function useStrumming(
  props: PerformProps,
  settings: GuitarSettings,
  strings: () => number[],
  spread: number,
  muted: boolean,
  strike: (
    string: number,
    midi: number,
    velocity: number,
    style?: string,
    off?: () => void,
    duration?: number,
  ) => void,
  damp: (notes: number[]) => void,
) {
  const [motion, setMotion] = useState<Motion>()
  const [holding, setHolding] = useState<Motion>()
  const [pulse, setPulse] = useState({ index: 0, startBeat: 0 })
  const run = useRef<StrumRun | null>(null)
  const gesture = useRef(0)
  const lastTap = useRef<{ time: number; motion: Motion; light: boolean } | undefined>(undefined)
  const firstTap = useRef(0)
  const bpm = props.free ? settings.bpm : props.bpm
  const timers = useRef<number[]>([])
  const queued = useRef(new Set<() => void>()).current
  const live = useRef({ spread, muted, strike, damp })
  useLayoutEffect(() => {
    live.current = { spread, muted, strike, damp }
  }, [spread, muted, strike, damp])

  function cancelStroke() {
    timers.current.forEach(clearTimeout)
    timers.current = []
    for (const off of queued) off()
    queued.clear()
    setMotion(undefined)
  }
  function stop() {
    clearTimeout(run.current?.timer)
    run.current = null
    lastTap.current = undefined
    setHolding(undefined)
    cancelStroke()
  }
  function release(owner: string) {
    const current = run.current
    if (!current || current.owner !== owner) return
    clearTimeout(current.timer)
    // A tap must finish sweeping the remaining strings of the current stroke.
    if (current.upcoming !== undefined && current.upcoming > props.audioTime()) cancelStroke()
    run.current = null
    setHolding(undefined)
  }
  function changeChord() {
    const current = run.current
    if (!current) {
      cancelStroke()
      return false
    }
    // If the next beat is already scheduled, replace it at the same time.
    if (current.upcoming !== undefined && current.upcoming > props.audioTime()) {
      clearTimeout(current.timer)
      cancelStroke()
      current.queue()
    }
    return true
  }

  function pressure(owner: string, velocity: number) {
    const current = run.current
    if (current?.owner === owner) current.velocity = velocity
  }
  function accent(pressed: boolean) {
    const current = run.current
    if (current && !current.owner.startsWith('touch')) current.velocity = pressed ? 1 : 0.74
  }
  function schedule(which: Motion, v: number, timing: StrikeTiming, step?: RhythmStep) {
    cancelStroke()
    const notes = strings()
    const { muted, spread } = live.current
    // Use the attack time, including lookahead, without delaying the player's input.
    const now = props.audioTime()
    const backing = props.backingBeat?.()
    const start = timing.group.start ?? now
    const startBeat =
      backing === undefined ? ((start - firstTap.current) * bpm) / 60 : backing + ((start - now) * bpm) / 60
    const accent =
      which === 'down' || which === 'up'
        ? beatAccent(settings.beatAccents, startBeat + (timing.offset * bpm) / 60, step?.strength)
        : 1
    const hits = stroke(notes, which, v, spread, step, settings.dynamics, gesture.current, accent)
    const gap = step?.gap ?? Infinity
    const style =
      muted || step?.touch === 'mute'
        ? 'mute'
        : hits.length > 1 && (which === 'up' || which === 'down')
          ? 'strum-' + which
          : undefined
    for (const hit of hits) {
      const offset = timing.offset + hit.delay / 1000
      const off = props.onPlay(notes[hit.string], hit.velocity, style, {
        group: timing.group,
        offset,
      })
      queued.add(off)
      const when = (timing.group.start ?? props.audioTime()) + offset
      const sound = () => {
        // A browser timeout can run before its corresponding audio frame.
        const remaining = (when - props.audioTime()) * 1000
        if (remaining > 0) {
          timers.current.push(window.setTimeout(sound, Math.max(4, remaining)))
          return
        }
        queued.delete(off)
        if (!hit.delay) {
          // On a light return the fretting hand stays down, leaving the lower strings ringing.
          if (step?.touch === 'chop' || step?.touch === 'mute') live.current.damp(notes.map(() => -1))
          else if (step?.index) live.current.damp(notes)
          setPulse({ index: step?.index ?? 0, startBeat })
          setMotion(which)
          timers.current.push(window.setTimeout(() => setMotion(undefined), Math.min(110, gap * 700)))
        }
        live.current.strike(hit.string, notes[hit.string], hit.velocity, style, off, hit.duration)
      }
      sound()
    }
  }
  function start(which: Motion, v: number, owner?: string) {
    const previous = lastTap.current
    stop()
    const group: StrikeTiming['group'] = {}
    // Give quick, repeated taps of the same key a lighter return. A deliberate accent wins.
    const now = props.audioTime()
    if (!previous || now - previous.time >= 240 / bpm) firstTap.current = now
    const light =
      !settings.beatAccents &&
      v < 1 &&
      previous?.motion === which &&
      !previous.light &&
      now - previous.time < 45 / bpm
    const initial = light ? v * (1 - 0.22 * dynamics[settings.dynamics].depth) : v
    lastTap.current = which === 'down' || which === 'up' ? { time: now, motion: which, light } : undefined
    if (lastTap.current) gesture.current++
    if (!settings.autoStrum || !owner || which === 'bass' || which === 'treble') {
      schedule(which, initial, { group, offset: 0 })
      return
    }
    const first = which
    const step = (n: number) => rhythmStep(settings.rhythm, n, first, bpm)
    let index = 1
    const current: StrumRun = { owner, queue, velocity: v }
    run.current = current
    setHolding(first)
    schedule(first, initial, { group, offset: 0 }, step(0))
    function queue() {
      if (run.current !== current || group.start === undefined) return
      const now = props.audioTime()
      current.upcoming = undefined
      const elapsed = now - group.start
      let next = step(index)
      while (next.offset < elapsed - 0.025) next = step(++index)
      const wait = next.offset - elapsed
      if (wait > 0.028) {
        current.timer = window.setTimeout(queue, (wait - 0.024) * 1000)
        return
      }
      current.upcoming = group.start + next.offset
      schedule(next.direction, current.velocity, { group, offset: next.offset }, next)
      const delay = current.upcoming + next.gap - 0.024 - props.audioTime()
      current.timer = window.setTimeout(
        () => {
          index++
          queue()
        },
        Math.max(0, delay) * 1000,
      )
    }
    queue()
  }
  return { motion, holding, pulse, start, release, stop, changeChord, pressure, accent }
}
