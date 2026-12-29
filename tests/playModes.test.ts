import test from 'node:test'
import assert from 'node:assert/strict'
import { loadPlayMode, savePlayMode } from '../src/playModes'

test('a new browser starts on the split three-row piano and remembers each instrument separately', (t) => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original)
    else Reflect.deleteProperty(globalThis, 'localStorage')
  })
  const saved = new Map<string, string>()
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => saved.get(key) ?? null,
      setItem: (key: string, value: string) => saved.set(key, value),
    },
  })

  assert.equal(loadPlayMode('piano.mode'), 'grid')
  assert.equal(loadPlayMode('piano.splitHands'), true)
  assert.equal(loadPlayMode('piano.oneRow'), true)
  assert.equal(loadPlayMode('piano.easy'), false)
  savePlayMode('piano.splitHands', false)
  savePlayMode('piano.mode', 'keyboard')
  savePlayMode('piano.easy', true)
  savePlayMode('piano.mode', 'duo')
  savePlayMode('piano.oneRow', false)
  savePlayMode('piano.pattern', '왈츠')
  savePlayMode('guitar.mode', '지판')
  savePlayMode('bass.style', '슬랩')
  savePlayMode('drums.dynamic', false)
  assert.equal(loadPlayMode('piano.mode'), 'duo')
  assert.equal(loadPlayMode('piano.splitHands'), false)
  assert.equal(loadPlayMode('piano.easy'), true)
  assert.equal(loadPlayMode('piano.oneRow'), false)
  assert.equal(loadPlayMode('piano.pattern'), '왈츠')
  assert.equal(loadPlayMode('guitar.mode'), '지판')
  assert.equal(loadPlayMode('bass.style'), '슬랩')
  assert.equal(loadPlayMode('drums.dynamic'), false)

  saved.set('justplay.piano.mode', '"unknown"')
  saved.set('justplay.piano.splitHands', '"false"')
  saved.set('justplay.guitar.mode', '{')
  assert.equal(loadPlayMode('piano.mode'), 'grid')
  assert.equal(loadPlayMode('piano.splitHands'), true)
  assert.equal(loadPlayMode('guitar.mode'), '스트럼')
  assert.equal(loadPlayMode('bass.style'), '슬랩')

  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get() {
      throw new Error('storage blocked')
    },
  })
  assert.doesNotThrow(() => savePlayMode('bass.style', '뮤트'))
  assert.equal(loadPlayMode('bass.style'), '핑거')
})
