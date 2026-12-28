import test from 'node:test'
import assert from 'node:assert/strict'
import { position, type Note } from '../src/types'
import { emptyProject } from '../src/project'
import { drumIndex, drumNames, drumStrike, oneHand, twoHands } from '../src/drums'

const pad = (key: string) => twoHands[drumIndex(twoHands, key)]
test('two hands put the kit and four techniques on distinct physical keys', () => {
  assert.equal(new Set(twoHands.map((p) => p.key)).size, 18)
  assert.deepEqual(
    [...'WERUIOSDFJKLXCVNM,'].map((k) => pad(k).midi),
    [50, 47, 45, 49, 51, 53, 37, 36, 38, 42, 46, 44, 40, 38, 42, 38, 38, 39],
  )
  assert.equal(pad('Comma').midi, 39)
  assert.equal(pad('Space').midi, 36)
  assert.equal(drumIndex(twoHands, 'Tab'), -1)
  assert.deepEqual(
    new Set(twoHands.filter((p) => !p.technique).map((p) => p.midi)),
    new Set(Object.keys(drumNames).map(Number)),
  )
})
test('original compact kit is still playable with one hand', () => {
  assert.deepEqual(
    [...'QWERASDF'].map((k) => oneHand[drumIndex(oneHand, k)].midi),
    [50, 45, 39, 49, 36, 38, 42, 46],
  )
  assert.equal(oneHand[drumIndex(oneHand, 'Space')].midi, 36)
  assert.equal(drumIndex(oneHand, 'V'), -1)
})
test('8th hats and 16th roll keep tempo and cycle accents', () => {
  for (const bpm of [40, 96, 125, 240]) {
    for (const key of ['V', 'N']) {
      const hits = Array.from({ length: 9 }, (_, i) => drumStrike(pad(key), i, bpm, 0.8))
      assert.equal(hits[0].offset, 0)
      assert.equal(hits[8].offset, (key === 'V' ? 240 : 120) / bpm)
      assert.ok(hits[1].velocity < hits[2].velocity && hits[2].velocity < hits[0].velocity)
      assert.equal(hits[4].velocity, 0.8)
      assert.ok(hits.every((h) => h.velocity > 0 && h.velocity <= 0.8))
    }
  }
})
test('ordinary strikes, ghost notes and flam grace notes are distinct', () => {
  const plain = drumStrike(pad('F'), 0, 96, 1)
  assert.equal(plain.interval, 0)
  assert.equal(plain.grace, undefined)
  assert.ok(drumStrike(pad('C'), 0, 96, 1).velocity < plain.velocity / 2)
  const flam = drumStrike(pad('M'), 0, 96, 0.75)
  assert.ok(flam.grace && flam.grace.gap > 0.02 && flam.grace.gap < 0.035)
  assert.ok(flam.grace.velocity < flam.velocity)
  assert.equal(flam.interval, 0)
})

test('quantization preserves the flam gap across grid lines and the loop boundary', () => {
  const p = emptyProject()
  const gap = (0.026 * p.bpm) / 60
  for (const quantize of [0, 0.5, 1])
    for (const start of [0, 0.11, 0.19, 15.98]) {
      p.quantize = quantize
      const first: Note = { id: 'a', track: 'drums', midi: 38, velocity: 0.3, duration: 0.15, start }
      const second = { ...first, id: 'b', velocity: 0.75, start: (start + gap) % 16, style: 'flam:' + gap }
      assert.ok(Math.abs(((position(second, p) - position(first, p) + 16) % 16) - gap) < 1e-10)
    }
})
