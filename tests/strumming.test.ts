import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  accentPresets,
  beatAccent,
  defaultBanks,
  defaultGuitarSettings,
  loadGuitarSettings,
  saveGuitarSettings,
  stringsFor,
  stroke,
} from '../src/guitar'
import { useStrumming } from '../src/useStrumming'

test('auto strum is opt-in, round trips and preserves earlier picking and rhythm preferences', () => {
  const saved = { pattern: 1, division: 3, bpm: 105, rhythm: 4, dynamics: 2 }
  let value = JSON.stringify(saved)
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: () => value,
      setItem: (_key: string, next: string) => {
        value = next
      },
    },
  })
  assert.equal(defaultGuitarSettings.autoStrum, false)
  assert.deepEqual(loadGuitarSettings(), { ...saved, autoStrum: false })
  for (const autoStrum of [true, false]) {
    saveGuitarSettings({ ...saved, autoStrum })
    assert.deepEqual(loadGuitarSettings(), { ...saved, autoStrum })
  }
  const custom = { ...saved, autoStrum: true, beatAccents: [2, 1, 0, 1, 2, 1, 0, 0] }
  saveGuitarSettings(custom)
  assert.deepEqual(loadGuitarSettings(), custom)
  for (const beatAccents of [[2], [2, 0, 1, 0, 3, 0, 1, 0], 'invalid']) {
    value = JSON.stringify({ ...custom, beatAccents })
    assert.deepEqual(loadGuitarSettings(), { ...saved, autoStrum: true })
  }
})

const strings = stringsFor(defaultBanks[0][0])
function rig(t: TestContext, autoStrum: boolean, rhythm = 0, beatAccents?: number[], backingStart?: number) {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 })
  Object.assign(globalThis, { window: { setTimeout } })
  const audioTime = () => Date.now() / 1000
  const strokes: { start: number; midi: number; style?: string; velocity: number }[] = []
  const damped: number[][] = []
  let player!: ReturnType<typeof useStrumming>
  function Harness() {
    player = useStrumming(
      {
        track: 'guitar',
        free: true,
        disabled: false,
        activeNotes: [],
        bpm: 120,
        audioTime,
        backingBeat: () =>
          backingStart === undefined ? undefined : (backingStart + (audioTime() - 1) * 2) % 4,
        onPlay(midi, velocity, style, timing) {
          const start = (timing!.group.start ??= audioTime()) + timing!.offset
          strokes.push({ start, midi, style, velocity })
          return () => {}
        },
      },
      { ...defaultGuitarSettings, autoStrum, rhythm, bpm: 120, beatAccents },
      () => strings,
      14,
      false,
      () => {},
      (notes) => damped.push(notes),
    )
    return null
  }
  renderToStaticMarkup(createElement(Harness))
  function wait(ms: number) {
    for (let i = 0; i < ms; i++) t.mock.timers.tick(1)
  }
  return { player, wait, strokes, damped }
}

test('accent slots wrap at the bar, allow early attacks and cover shuffle and sixteenths', () => {
  const offbeat = accentPresets[2].levels
  for (const beat of [-0.5, 0.5, 2 / 3, 1.75, 3.5, 4.5]) assert.equal(beatAccent(offbeat, beat), 1)
  for (const beat of [-0.05, 0, 0.25, 2.96, 4]) assert.ok(beatAccent(offbeat, beat) < 1)
  assert.equal(beatAccent(undefined, 0, 0.42), 0.42)
})

test('manual downstrokes use elapsed beats, including rests, and restart after a bar of silence', (t) => {
  const { player, wait, strokes } = rig(t, false, 0, accentPresets[0].levels)
  for (const elapsed of [0, 250, 750, 250, 2000]) {
    wait(elapsed)
    player.start('down', 0.74)
  }
  const starts = strokes.filter((hit) => hit.midi === 48)
  assert.deepEqual(
    starts.map((hit) => hit.start),
    [1, 1.25, 2, 2.25, 4.25],
  )
  const [first, off, third, nextOff, reset] = starts.map((hit) => hit.velocity)
  assert.ok(first > off * 1.5 && third > nextOff * 1.5 && reset > nextOff * 1.5)
})

test('held strokes follow the backing beat across the bar even when started on beat four', (t) => {
  const { player, wait, strokes } = rig(t, true, 3, accentPresets[1].levels, 3)
  player.start('down', 0.74, 'ArrowDown')
  wait(1100)
  player.release('ArrowDown')
  const starts = strokes.filter((hit) => hit.midi === 48)
  assert.deepEqual(
    starts.map((hit) => hit.start),
    [1, 1.5, 2],
  )
  assert.ok(starts[0].velocity > starts[1].velocity && starts[2].velocity > starts[1].velocity)
})

test('a manual upstroke follows the backing offbeat without shifting the input', (t) => {
  const { player, wait, strokes } = rig(t, false, 0, accentPresets[2].levels, 1.5)
  player.start('up', 0.74)
  wait(250)
  player.start('up', 0.74)
  assert.ok(strokes[0].velocity > strokes[5].velocity)
  assert.equal(strokes[5].start, 1.25)
})

test('holding a manual stroke plays one whole chord, independent of selected rhythm', (t) => {
  const { player, wait, strokes } = rig(t, false, 6)
  player.start('down', 0.74, 'ArrowDown')
  wait(900)
  player.release('ArrowDown')
  assert.deepEqual(
    strokes.map((n) => n.midi),
    [48, 52, 55, 60, 64],
  )
  player.start('up', 0.74, 'touch1')
  wait(900)
  assert.deepEqual(
    strokes.slice(5).map((n) => n.midi),
    [64, 60, 55, 52, 48],
  )
})

test('holding an automatic stroke follows the beat and leaves matching bass strings ringing on a brush', (t) => {
  const { player, wait, strokes, damped } = rig(t, true)
  player.start('down', 0.74, 'touch1')
  wait(360)
  assert.deepEqual(
    strokes.map((n) => n.midi),
    [48, 52, 55, 60, 64, 64, 60],
  )
  assert.equal(strokes[0].style, 'strum-down')
  assert.equal(strokes[5].style, 'strum-up')
  assert.equal(strokes[5].start, 1.25)
  assert.deepEqual(damped, [strings])
  player.release('touch1')
  wait(800)
  assert.equal(strokes.length, 7)
})

test('a short tap completes a single sweep even with automatic strokes enabled', (t) => {
  const { player, wait, strokes } = rig(t, true)
  player.start('up', 0.74, 'K')
  player.release('K')
  wait(900)
  assert.deepEqual(
    strokes.map((n) => n.midi),
    [64, 60, 55, 52, 48],
  )
})

test('repeated manual sweeps vary in timing and pressure while keeping the beat and string order', () => {
  const passes = Array.from({ length: 8 }, (_, i) => stroke(strings, 'down', 0.74, 14, undefined, 1, i))
  assert.ok(new Set(passes.map((hits) => hits.at(-1)!.delay)).size > 2)
  assert.ok(new Set(passes.map((hits) => hits[1].velocity)).size > 2)
  for (const hits of passes) {
    assert.equal(hits[0].delay, 0)
    assert.deepEqual(
      hits.map((h) => h.string),
      [1, 2, 3, 4, 5],
    )
    assert.ok(hits.every((h, i) => h.velocity > 0 && h.velocity <= 1 && (!i || hits[i - 1].delay < h.delay)))
  }
})
