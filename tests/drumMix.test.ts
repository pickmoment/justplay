import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { DrumMixer } from '../src/DrumSurface'
import { Engine } from '../src/audio'
import { drumGain, drumNames, loadDrumVolumes, saveDrumVolumes } from '../src/drums'
import { Studio } from '../src/studio'

test('the mixer has independent gain, preview and reset controls for every sound', () => {
  const mix = { levels: { 36: 0, 38: 150 }, set() {}, preview() {} }
  const html = renderToStaticMarkup(createElement(DrumMixer, { mix, close() {} }))
  assert.equal(html.match(/type="range"/g)?.length, Object.keys(drumNames).length)
  for (const name of Object.values(drumNames))
    for (const action of ['볼륨', '미리 듣기', '볼륨 초기화'])
      assert.ok(html.includes('aria-label="' + name + ' ' + action + '"'))
  assert.match(html, /aria-label="킥 볼륨" aria-valuetext="0%"/)
  assert.match(html, /aria-label="스네어 볼륨" aria-valuetext="150%"/)
})

test('stored gain accepts mute and boost, ignores invalid levels and follows GM aliases', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  let value = ''
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: () => value,
      setItem: (_key: string, next: string) => {
        value = next
      },
    },
  })
  try {
    assert.deepEqual(loadDrumVolumes(), {})
    saveDrumVolumes({ 36: 0, 38: -2, 42: 151, 49: 150, 99: 40 })
    const levels = loadDrumVolumes()
    assert.deepEqual(levels, { 36: 0, 49: 150 })
    assert.equal(drumGain(levels, 35), 0)
    assert.equal(drumGain(levels, 57), 1.5)
    assert.equal(drumGain(levels, 38), 1)
  } finally {
    if (original) Object.defineProperty(globalThis, 'localStorage', original)
    else Reflect.deleteProperty(globalThis, 'localStorage')
  }
})

test('previewing sounds bypasses first-hit loop capture and the live recorder', () => {
  const studio = new Studio()
  const heard: number[] = []
  Object.assign(studio, {
    ctx: { state: 'running', currentTime: 1 },
    engine: {
      play(_track: string, midi: number) {
        heard.push(midi)
      },
    },
  })
  studio.drumLoop.toggle()
  studio.perform = () => assert.fail('preview entered the recorder')
  studio.drumMix.preview(38)
  assert.deepEqual(heard, [38])
  assert.equal(studio.drumLoop.snapshot().running, false)
  assert.equal(studio.drumLoop.hasNotes, false)
})

test('live and loop hits share a gain after the note envelope and before the drum track', () => {
  class Node {
    output!: Node
    connect(next: Node) {
      return (this.output = next)
    }
    start() {}
    stop() {}
    Q = { value: 0 }
    frequency = { value: 0, setValueAtTime() {}, setTargetAtTime() {} }
    gain = {
      value: 1,
      cancelScheduledValues() {},
      setValueAtTime() {},
      linearRampToValueAtTime() {},
      setTargetAtTime(v: number) {
        this.value = v
      },
    }
  }
  const sources: Node[] = []
  const context = {
    currentTime: 0,
    sampleRate: 44100,
    destination: new Node(),
    createGain: () => new Node(),
    createWaveShaper: () => new Node(),
    createBiquadFilter: () => new Node(),
    createOscillator() {
      const source = new Node()
      sources.push(source)
      return source
    },
  }
  const engine = new Engine(context as unknown as BaseAudioContext, { 36: 50 })
  engine.play('drums', 36, 0.8, 0)
  engine.play('drums', 35, 0.4, 1, undefined, undefined, true)
  engine.play('drums', 37, 0.8, 0)
  const [kick, loopKick, rim] = sources.map((source) => source.output.output.output.output)
  assert.equal(kick, loopKick)
  assert.notEqual(kick, rim)
  assert.equal(kick.output, rim.output)
  assert.equal(kick.gain.value, 0.5)
  engine.setDrumVolumes({ 36: 0, 37: 150 })
  assert.equal(kick.gain.value, 0)
  assert.equal(rim.gain.value, 1.5)
  assert.equal(kick.output.gain.value, 1)
  engine.setDrumVolumes({})
  assert.equal(kick.gain.value, 1)
})
