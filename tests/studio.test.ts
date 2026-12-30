import assert from 'node:assert/strict'
import test from 'node:test'
import { Studio } from '../src/studio'
import { captureKeys } from '../src/transcription'
import { emptyProject } from '../src/project'
import type { Note } from '../src/types'

function rig(start = 0) {
  let tick: (() => void) | undefined
  Object.assign(globalThis, {
    window: {
      setInterval(fn: () => void) {
        tick = fn
        return 1
      },
      clearInterval() {
        tick = undefined
      },
      setTimeout() {
        return 2
      },
      clearTimeout() {},
      dispatchEvent() {},
    },
  })
  const studio = new Studio()
  const ctx = { state: 'running', currentTime: 10 }
  const queued: { midi: number; at: number; duration?: number }[] = []
  const engine = {
    play(_track: string, midi: number, _velocity: number, at: number, duration?: number) {
      if (duration !== undefined) queued.push({ midi, at, duration })
      return () => {}
    },
    click(at: number) {
      queued.push({ midi: -1, at })
    },
    cancelSequence(now: number) {
      for (let i = queued.length - 1; i >= 0; i--) if (queued[i].at >= now) queued.splice(i, 1)
    },
    setMixer() {},
    stop() {},
  }
  const note: Note = { track: 'piano', midi: 60, velocity: 1, id: 'original', start, duration: 0.25 }
  const project = { ...emptyProject(), bpm: 120, bars: 1, notes: [note] }
  Object.assign(studio, { ctx, engine, s: { ...studio.snapshot(), project, inStudio: true } })
  function advance(seconds: number) {
    ctx.currentTime = 10 + seconds
    tick?.()
  }
  return { studio, advance, queued }
}

test('snap and metronome changes replace only future events in the lookahead window', () => {
  const { studio, advance, queued } = rig(0.94)
  studio.play()
  advance(0.42)
  assert.deepEqual(
    queued.map((n) => n.at),
    [10.47],
  )
  studio.change({ ...studio.snapshot().project, quantize: 1 })
  studio.toggleMetro()
  assert.deepEqual(
    queued.map((n) => n.at),
    [10.5, 10.5],
  )
  studio.toggleMetro()
  advance(0.52)
  assert.deepEqual(
    queued.map((n) => n.at),
    [10.5],
  )
  studio.history()
  assert.deepEqual(
    queued.map((n) => n.at),
    [10.5],
  )
})

test('turning off repeat in a later pass cancels the queued downbeat and finishes that pass', () => {
  const { studio, advance, queued } = rig()
  studio.play()
  advance(3.95)
  assert.deepEqual(
    queued.map((n) => n.at),
    [10, 14],
  )
  studio.toggleLoop()
  advance(3.99)
  assert.equal(studio.snapshot().playing, true)
  assert.deepEqual(
    queued.map((n) => n.at),
    [10],
  )
  advance(4)
  assert.equal(studio.snapshot().playing, false)
})

test('live additions, releases and cancellations affect the next pass without replaying the attack', () => {
  const { studio, advance, queued } = rig()
  studio.record()
  const off = studio.perform('piano', 65, 1)
  studio.perform('piano', 68, 1, undefined, { group: {}, offset: 0.02 })()
  advance(0.25)
  off()
  assert.deepEqual(studio.active('piano'), [])
  advance(1.95)
  advance(2)
  assert.deepEqual(
    queued.map((n) => n.midi),
    [60, 60, 65],
  )
  assert.equal(queued.at(-1)?.duration, 0.25)
  assert.deepEqual(studio.active('piano'), [60, 65])
})

test('piano lessons score melody notes independently of the chord accompaniment', () => {
  const { studio } = rig()
  Object.assign(studio, { s: { ...studio.snapshot(), inStudio: false } })
  const heard: number[] = []
  studio.pianoInput = (n) => heard.push(n)
  studio.perform('piano', 48, 1, undefined, { group: {}, offset: 0, accompaniment: true })()
  studio.perform('piano', 60, 1)()
  assert.deepEqual(heard, [60])
})

test('step input excludes backing, released pedal notes, and other instruments', () => {
  const { studio } = rig()
  Object.assign(studio, { s: { ...studio.snapshot(), inStudio: false } })
  let candidate: number[] = []
  studio.transcriptionInput = captureKeys((keys) => {
    candidate = keys.map((key) => key.midi)
  })
  const first = studio.perform('piano', 60, 1)
  const second = studio.perform('piano', 64, 1)
  assert.deepEqual(candidate, [60, 64])
  first.lift?.()
  studio.perform('bass', 44, 1)()
  studio.perform('piano', 48, 1, undefined, { group: {}, offset: 0, accompaniment: true })()
  assert.deepEqual(candidate, [60, 64])
  studio.perform('piano', 67, 1)()
  assert.deepEqual(candidate, [64, 67])
  first()
  second()
  studio.perform('piano', 61, 1)()
  assert.deepEqual(candidate, [61])
  assert.equal(studio.snapshot().take, undefined)
})

test('practice scores only audible strokes at the original audio time despite timer stalls', () => {
  const { studio, advance } = rig(1)
  studio.practice('piano')
  studio.play()
  const strike = () => studio.perform('piano', 60, 1, undefined, { group: { start: 10 }, offset: 0.5 })
  strike()()
  const off = strike()
  advance(0.49)
  assert.equal(studio.result.total, 0)
  advance(0.8)
  off()
  assert.equal(studio.result.total, 1)
  assert.equal(studio.result.correct, 1)
})
