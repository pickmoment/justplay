import test from 'node:test'
import assert from 'node:assert/strict'
import { statSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  keyboardSample,
  keyboardSounds,
  loadKeyboardSounds,
  panFlute,
  saveKeyboardSounds,
  soundProgram,
  soundStyle,
} from '../src/keyboardSounds'
import { NoteSound, SoundPicker } from '../src/SoundPicker'
import { Studio } from '../src/studio'
import { readMidi, readPerformance, writeMidi } from '../src/midi'
import { LiveTake, reviewPlayback } from '../src/liveTake'

test('all keyboard programs have reachable local samples and appear in the picker', () => {
  const html = renderToStaticMarkup(createElement(SoundPicker, { studio: new Studio(), close() {} }))
  assert.equal(new Set(keyboardSounds.map((s) => s.program)).size, 23)
  const editor = renderToStaticMarkup(createElement(NoteSound, { change() {} }))
  for (const name of ['첼로', '오보에', '가야금', '대금', '오카리나']) {
    assert.ok(html.includes(name) && editor.includes(name))
  }
  assert.doesNotMatch(html + editor, /대나무 피리/)
  assert.equal(soundProgram('keys:77'), 79)
  for (const { program, name } of keyboardSounds) {
    assert.ok(html.includes(name))
    assert.equal(soundProgram(soundStyle(program)), program)
    if (!program) continue
    assert.ok(statSync(new URL('../public/sounds/keys-' + program + '.mp3', import.meta.url)).size > 400000)
    const slots = new Set()
    for (let midi = 0; midi < 128; midi++) {
      const { root, index } = keyboardSample(program, midi)
      if (midi >= 36 && midi <= 84) assert.ok(Math.abs(midi - root) <= 2)
      slots.add(index)
    }
    assert.equal(slots.size, program === 65 ? 13 : 16)
  }
  assert.equal(soundProgram('keys:999'), 0)
  assert.equal(soundProgram('slide:2'), 0)
})

test('held instruments use the matched loop of the nearest sample without retiming it', () => {
  for (const program of [16, 21, 40, 42, 48, 65, 68, 73, 75, 79, 89, 14, 114, 98, 46, panFlute]) {
    const ends = new Set<number>()
    for (let midi = 0; midi < 128; midi++) {
      const sample = keyboardSample(program, midi)
      assert.ok(sample.sustain && sample.loopEnd >= 2 && sample.loopEnd <= 2.8)
      assert.equal(sample.loopEnd, keyboardSample(program, sample.root).loopEnd)
      ends.add(sample.loopEnd)
    }
    assert.ok(ends.size > 1)
  }
  for (const program of [0, 4, 5, 10, 107, 108]) assert.equal(keyboardSample(program, 60).sustain, false)
  assert.equal(keyboardSample(88, 60).loopEnd, 2.55)
})

test('all meditation sounds are grouped in both pickers and sustain while held', () => {
  const picker = renderToStaticMarkup(createElement(SoundPicker, { studio: new Studio(), close() {} }))
  const editor = renderToStaticMarkup(createElement(NoteSound, { style: soundStyle(114), change() {} }))
  const section = picker.split('aria-label="명상"')[1].split('</section>')[0]
  const group = editor.split('<optgroup label="명상">')[1].split('</optgroup>')[0]
  for (const name of ['싱잉볼', '핸드팬', '크리스털 벨', '오카리나', '팬플루트', '하프', '명상 패드']) {
    assert.ok(section.includes(name) && group.includes(name))
  }
  assert.match(group, /<option value="114" selected="">핸드팬/)
  for (const program of [14, 114, 98, 79, panFlute, 46, 88])
    assert.equal(keyboardSample(program, 60).sustain, true)
})

test('an explicit grand piano on the left stays distinct from following the main sound', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  let data = ''
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: () => data,
      setItem: (_key: string, value: string) => {
        data = value
      },
    },
  })
  try {
    assert.deepEqual(loadKeyboardSounds(), { main: 0 })
    saveKeyboardSounds({ main: 73, left: 0 })
    assert.deepEqual(loadKeyboardSounds(), { main: 73, left: 0 })
    saveKeyboardSounds({ main: 73 })
    assert.deepEqual(loadKeyboardSounds(), { main: 73 })
    saveKeyboardSounds({ main: 114, left: 88 })
    assert.deepEqual(loadKeyboardSounds(), { main: 114, left: 88 })
    data = '{"main":77,"left":77}'
    assert.deepEqual(loadKeyboardSounds(), { main: 79, left: 79 })
    saveKeyboardSounds({ main: panFlute, left: 75 })
    assert.deepEqual(loadKeyboardSounds(), { main: panFlute, left: 75 })
    data = '{"main":777,"left":-1}'
    assert.deepEqual(loadKeyboardSounds(), { main: 0 })
  } finally {
    if (original) Object.defineProperty(globalThis, 'localStorage', original)
    else Reflect.deleteProperty(globalThis, 'localStorage')
  }
})

test('pan flute and daegeum use separate GM programs and old daegeum files retain their voice', async () => {
  const take = new LiveTake(120, 0, () => {})
  take.capture('piano', 60, 0.75, take.start, 'keys:75')!(take.start + 0.5)
  take.capture('piano', 64, 0.75, take.start, soundStyle(panFlute))!(take.start + 0.5)
  const file = await writeMidi(take.project(take.start + 1)!).arrayBuffer()
  const bytes = Buffer.from(file)
  const daegeumChange = bytes.indexOf(Buffer.from([0, 0xc0, 77, 0, 0x90]))
  assert.ok(daegeumChange >= 0)
  assert.ok(bytes.includes(Buffer.from([0, 0xc3, 75, 0, 0x93])))
  // Restore the old GM program on the daegeum track, leaving its name intact.
  bytes[daegeumChange + 2] = 75
  for (const notes of [readMidi(file).notes, readPerformance(file)]) {
    assert.deepEqual(
      notes.map((n) => n.style),
      ['keys:75', soundStyle(panFlute)],
    )
  }
})

test('simultaneous timbres on the same pitch survive take review, MIDI export, import and lesson playback', async () => {
  const take = new LiveTake(120, 0, () => {})
  for (const { program } of keyboardSounds)
    take.capture('piano', 60, 0.75, take.start, soundStyle(program))!(take.start + 0.5)
  for (const track of ['drums', 'bass', 'guitar'] as const)
    take.capture(track, 48, 0.7, take.start)!(take.start + 0.25)
  const p = take.project(take.start + 1)!
  const file = await writeMidi(p).arrayBuffer()
  // Sounds beyond the 13 free channels are routed to a second MIDI port.
  const ports = Buffer.from(file)
    .toString('hex')
    .match(/ff210101/g)
  assert.equal(ports?.length, keyboardSounds.length - 13)
  for (const notes of [reviewPlayback(p, 0).notes, readMidi(file).notes, readPerformance(file)]) {
    const piano = notes.filter((n) => n.track === 'piano')
    assert.deepEqual(
      piano.map((n) => soundProgram(n.style)),
      keyboardSounds.map((s) => s.program),
    )
    assert.ok(piano.every((n) => n.midi === 60 && n.start === 0))
    assert.deepEqual(new Set(notes.map((n) => n.track)), new Set(['piano', 'guitar', 'bass', 'drums']))
  }
})

test('a sound check plays a short chord without triggering lesson scoring or recording', async () => {
  const studio = new Studio()
  const played: number[] = []
  let stops = 0
  Object.assign(studio, {
    ctx: { state: 'running', currentTime: 0 },
    engine: {
      play(_track: string, midi: number) {
        played.push(midi)
        return (_when: number | undefined, mode?: string) => {
          assert.equal(mode, 'cancel')
          stops++
        }
      },
    },
  })
  studio.perform = () => assert.fail('entered recorder')
  studio.pianoInput = () => assert.fail('advanced lesson')
  const stop = studio.previewKeyboard(0, () => assert.fail('preview failed'))
  await Promise.resolve()
  assert.deepEqual(played, [60, 64, 67])
  stop()
  assert.equal(stops, 3)
})
