import test from 'node:test'
import assert from 'node:assert/strict'
import { demoProject, resizeProject } from '../src/project'
import { audible, position, tracks } from '../src/types'

test('the example has four playable parts and can be shortened without changing the original', () => {
  const p = demoProject()
  const short = resizeProject(p, 2)
  for (const track of tracks) assert.ok(short.notes.some((n) => n.track === track))
  assert.ok(short.notes.every((n) => n.start < 8 && n.duration > 0 && n.velocity > 0))
  assert.equal(p.bars, 4)
  assert.ok(p.notes.some((n) => n.start >= 8))
  assert.ok(p.notes.filter((n) => n.track === 'bass').every((n) => n.midi >= 28 && n.midi <= 48))
})

test('quantization interpolates towards sixteenths and wraps at the end of a loop', () => {
  const p = demoProject()
  const n = { ...p.notes[0], start: 15.94 }
  assert.equal(position(n, p), 15.94)
  assert.ok(Math.abs(position(n, { ...p, quantize: 0.5 }) - 15.97) < 1e-9)
  assert.equal(position(n, { ...p, quantize: 1 }), 0)
  assert.equal(n.start, 15.94)
})

test('solo supports multiple tracks, and muting a soloed part remains possible', () => {
  const { mixer } = demoProject()
  mixer.bass.solo = mixer.guitar.solo = true
  assert.deepEqual(
    tracks.filter((t) => audible(mixer, t)),
    ['guitar', 'bass'],
  )
  mixer.guitar.muted = true
  assert.deepEqual(
    tracks.filter((t) => audible(mixer, t)),
    ['bass'],
  )
})
