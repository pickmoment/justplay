import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { LiveTake, maxTakeBars, reviewPlayback } from '../src/liveTake'
import { readMidi, writeMidi } from '../src/midi'
import { Studio } from '../src/studio'
import { RecordButton } from '../src/RecordButton'
import { TakeEditor } from '../src/TakeEditor'

test('four count-in clicks use the audio clock and do not turn into notes', async () => {
  const clicks: [number, boolean][] = []
  const take = new LiveTake(120, 10, (t, a) => clicks.push([t, a]))
  assert.deepEqual(clicks, [
    [10, true],
    [10.5, false],
    [11, false],
    [11.5, false],
  ])
  assert.equal(take.beat(12), 0)
  assert.equal(take.capture('piano', 62, 0.4, 11.999), undefined)
  assert.equal(take.project(12), undefined)
  const release = take.capture('piano', 60, 0.8, 12)!
  const off = take.capture('guitar', 64, 0.7, 12.125, 'strum-up')!
  take.capture('drums', 38, 0.75, 12.25)?.(12.27)
  take.capture('guitar', 68, 0.58, 12.35)?.(12.31)
  off(12.875)
  release(14.5)
  const p = take.project(14.5)!
  assert.equal(p.bars, 2)
  assert.equal(p.bpm, 120)
  assert.deepEqual(
    p.notes.map((n) => [n.track, n.start, n.duration, n.style]),
    [
      ['piano', 0, 5, undefined],
      ['guitar', 0.25, 1.5, 'strum-up'],
      ['drums', 0.5, 0.15, undefined],
    ],
  )
  const imported = readMidi(await writeMidi(p).arrayBuffer())
  assert.deepEqual(
    imported.notes.map((n) => [n.midi, n.start, n.duration]),
    [
      [60, 0, 5],
      [64, 0.25, 1.5],
      [38, 0.5, 0.15],
    ],
  )
  const clip = reviewPlayback(p, 1)
  assert.deepEqual(
    clip.notes.map((n) => [n.midi, n.start, n.duration]),
    [[60, 0, 0.5]],
  )
})

test('the take stops at 64 bars without wrapping or truncating earlier notes', () => {
  const take = new LiveTake(60, 0, () => {})
  const end = take.start + maxTakeBars * 4
  take.capture('bass', 40, 1, take.start)?.(take.start + 1)
  take.capture('bass', 45, 0.8, end - 0.5)?.(end + 1)
  assert.equal(take.capture('bass', 50, 0.9, end), undefined)
  const p = take.project(end + 0.1)!
  assert.equal(p.bars, 64)
  assert.deepEqual(
    p.notes.map((n) => [n.start, n.duration]),
    [
      [0, 1],
      [255.5, 0.5],
    ],
  )
})

function rig() {
  const timers = new Set<() => void>()
  Object.assign(globalThis, {
    window: {
      setInterval: (fn: () => void) => {
        timers.add(fn)
        return fn
      },
      clearInterval: (fn: () => void) => timers.delete(fn),
      dispatchEvent: () => {},
    },
  })
  const studio = new Studio()
  const ctx = { state: 'running', currentTime: 10 }
  const clicks: number[] = []
  const notes: number[] = []
  Object.assign(studio, {
    ctx,
    engine: {
      click: (at: number) => clicks.push(at),
      play: (_t: string, midi: number) => {
        notes.push(midi)
        return () => {}
      },
      stopLoop: () => {},
      stop: () => {},
    },
  })
  studio.notify = () => {}
  studio.drumLoop.setTempo(120)
  return { studio, ctx, timers, clicks, notes }
}

test('recording stays in free play, cancels count-in, releases held notes and preserves the current room', async () => {
  const { studio, ctx, timers, clicks } = rig()
  const room = studio.snapshot().project
  studio.startTake('piano')
  assert.equal(clicks.length, 4)
  studio.perform('piano', 64, 0.8)()
  studio.finishTake()
  assert.equal(studio.snapshot().review, undefined)
  assert.equal(timers.size, 0)
  studio.startTake('piano')
  assert.equal(studio.snapshot().inStudio, false)
  ctx.currentTime = studio.snapshot().take!.start
  studio.perform('piano', 60, 0.7)
  ctx.currentTime += 0.5
  studio.perform('drums', 38, 0.75)()
  studio.perform('guitar', 63, 0.7, 'strum-down', { group: {}, offset: 0.1 })
  studio.finishTake()
  const { review, take, project } = studio.snapshot()
  assert.equal(take, undefined)
  assert.equal(project, room)
  assert.notEqual(review!.project.id, room.id)
  assert.equal(studio.drumLoop.snapshot().synced, false)
  assert.deepEqual(
    review!.project.notes.map((n) => [n.track, n.midi, n.duration]),
    [
      ['piano', 60, 1],
      ['drums', 38, 0.15],
    ],
  )
  // No IndexedDB in Node. The unsaved recording must stay editable and exportable.
  assert.equal(await review!.saved, false)
  const html = renderToStaticMarkup(createElement(TakeEditor, { studio, review: review! }))
  for (const text of [
    'MIDI 편집',
    '마디 선택',
    '피아노',
    '드럼',
    '시작 박',
    '길이 (박)',
    '세기',
    '되돌리기',
    '전체 듣기',
    '여기부터 듣기',
  ])
    assert.ok(html.includes(text))
  studio.closeReview()
  assert.equal(studio.snapshot().review, undefined)
  assert.equal(timers.size, 0)
})

test('cancelling preparation keeps the existing drum pattern and metronome available', () => {
  const { studio, timers } = rig()
  const loop = studio.drumLoop
  loop.toggle()
  studio.perform('drums', 36, 0.8)()
  loop.toggleMetro()
  const before = loop.snapshot()
  studio.startTake('drums')
  assert.equal(loop.recording, false)
  studio.finishTake()
  assert.deepEqual(loop.snapshot(), before)
  assert.equal(timers.size, 1)
  loop.stop()
})

test('drum accompaniment starts on the downbeat and is never copied into the new take', () => {
  const { studio, ctx, timers, notes } = rig()
  const loop = studio.drumLoop
  loop.toggle()
  studio.perform('drums', 36, 0.8)()
  const layers = loop.snapshot().layers
  studio.startTake('drums')
  const take = studio.snapshot().take!
  const html = renderToStaticMarkup(
    createElement(RecordButton, { studio, take, track: 'drums', disabled: false }),
  )
  assert.match(html, /녹음 준비/)
  assert.match(html, /<strong>4<\/strong>/)
  assert.equal(loop.recording, false)
  ctx.currentTime = take.start - 0.2
  timers.forEach((fn) => fn())
  assert.deepEqual(notes, [36])
  ctx.currentTime = take.start
  timers.forEach((fn) => fn())
  assert.deepEqual(notes, [36, 36])
  studio.perform('drums', 42, 0.72)()
  ctx.currentTime = take.start + 128
  timers.forEach((fn) => fn())
  assert.equal(timers.size, 0)
  assert.equal(loop.snapshot().layers, layers)
  assert.deepEqual(
    studio.snapshot().review!.project.notes.map((n) => n.midi),
    [42],
  )
})
