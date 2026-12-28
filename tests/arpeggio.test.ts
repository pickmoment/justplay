import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { Children, createElement, isValidElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Guitar } from '../src/GuitarSurface'

type Control = {
  children?: ReactNode
  'aria-label'?: string
  onClick: (event: { detail: number }) => void
  onPointerDown: (event: object) => void
  onPointerUp: (event: object) => void
}

// Exercise the chord buttons and the real per-string voice lifetimes together.
function rig(t: TestContext) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  Object.assign(globalThis, { window: { setTimeout } })
  let clock = 0
  const audioTime = () => clock / 1000
  const notes: { midi: number; start: number; end?: number }[] = []
  const controls = new Map<string, Control>()
  function collect(tree: ReactNode, group = '') {
    Children.forEach(tree, (child, i) => {
      if (!isValidElement<Control>(child)) return
      const label = child.props['aria-label']
      if (child.type === 'button') controls.set(label ?? group + i, child.props)
      else collect(child.props.children, label ?? '')
    })
  }
  function Harness() {
    collect(
      Guitar({
        track: 'guitar',
        bpm: 120,
        free: false,
        disabled: false,
        activeNotes: [],
        audioTime,
        onPlay(midi, _velocity, _style, timing) {
          const start = timing ? (timing.group.start ??= audioTime()) + timing.offset : audioTime()
          const note: (typeof notes)[number] = { midi, start }
          notes.push(note)
          return () => {
            note.end = audioTime()
          }
        },
      }),
    )
    return null
  }
  renderToStaticMarkup(createElement(Harness))
  function wait(ms: number) {
    for (let i = 0; i < ms; i++) {
      clock++
      t.mock.timers.tick(1)
    }
  }
  const pad = controls.get('아르페지오')!
  const click = (label: string) => controls.get(label)!.onClick({ detail: 0 })
  function stall(ms: number) {
    clock += ms
    t.mock.timers.tick(ms)
  }
  return { notes, wait, pad, click, stall }
}

test('a delayed timer skips missed plucks without shifting the next pattern step', (t) => {
  const { notes, wait, pad, stall } = rig(t)
  pad.onPointerDown({
    pointerId: 1,
    button: 0,
    clientY: 0,
    preventDefault() {},
    currentTarget: { setPointerCapture() {}, getBoundingClientRect: () => ({ top: 0, height: 100 }) },
  })
  stall(460)
  assert.equal(notes.length, 1)
  wait(50)
  assert.deepEqual(
    notes.map((n) => n.start),
    [0, 0.5],
  )
  pad.onPointerUp({ pointerId: 1 })
})

test('changing chords replaces the queued pluck on the beat and leaves other strings ringing', (t) => {
  const { notes, wait, pad, click } = rig(t)
  pad.onPointerDown({
    pointerId: 1,
    button: 0,
    clientY: 0,
    preventDefault() {},
    currentTarget: { setPointerCapture() {}, getBoundingClientRect: () => ({ top: 0, height: 100 }) },
  })
  wait(230)
  click('기타 코드2') // C -> Am
  assert.deepEqual(notes, [
    { midi: 48, start: 0 },
    { midi: 55, start: 0.25, end: 0.23 },
    { midi: 57, start: 0.25 },
  ])
  wait(510)
  t.mock.timers.tick(12) // JS timer fires before the audio clock reaches the next pluck.
  click('기타 코드1') // Am -> G
  assert.equal(notes[2].end, undefined)
  assert.deepEqual(notes.at(-1), { midi: 55, start: 0.75 })
  wait(15)
  assert.equal(notes[2].end, 0.75)
  pad.onPointerUp({ pointerId: 1 })
  wait(300)
  assert.equal(notes.length, 6)
  assert.equal(notes[0].end, undefined)
  click('컷')
  assert.ok(notes.every((note) => note.end !== undefined))
})

test('individual arpeggio taps ring across chords and stop on a new attack or natural expiry', (t) => {
  const { notes, wait, click } = rig(t)
  click('아르페지오')
  wait(100)
  click('기타 코드2')
  assert.equal(notes[0].end, undefined)
  wait(100)
  click('아르페지오')
  assert.equal(notes[0].end, 0.2)
  assert.equal(notes[1].midi, 45)
  wait(3950)
  assert.equal(notes[1].end, 4.15)
})
