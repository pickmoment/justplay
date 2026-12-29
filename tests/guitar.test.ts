import test from 'node:test'
import assert from 'node:assert/strict'
import {
  arpeggio,
  arpPatterns,
  chordLayout,
  leadIndex,
  leadKeys,
  stringSwitch,
  moveStrings,
  positions,
  restoreBanks,
  strokeKeys,
  rhythmStep,
  rhythms,
  defaultBanks,
  stringsFor,
  stroke,
  qualities,
  roots,
  tuning,
  chordName,
} from '../src/guitar'
import { demoProject } from '../src/project'
import { naturalRows } from '../src/piano'

test('G and H move a single string, stop at the ends and keep the 5 shortcut', () => {
  let offset = 0
  const ranges = [...'GHHHGGG'].map((key) => {
    offset = moveStrings(offset, key as 'G' | 'H')
    return offset
  })
  assert.deepEqual(ranges, [0, 1, 2, 2, 1, 0, 0])
  assert.deepEqual(
    [0, 1, 2].map((i) => moveStrings(i, '5')),
    [2, 0, 0],
  )
})

test('fretboard keys split four per hand and match the piano in all three string ranges', () => {
  assert.deepEqual(leadKeys, ['12347890', 'QWERUIOP', 'ASDFJKL;', 'ZXCVM,./'])
  assert.deepEqual(leadKeys.slice(1), naturalRows)
  assert.equal(new Set(leadKeys.join('')).size, 32)
  const reachable = new Set<number>()
  for (const offset of [0, 1, 2]) {
    for (const [row, keys] of leadKeys.entries()) {
      for (const [col, key] of [...keys].entries()) {
        const code = key === ',' ? 'Comma' : key === '.' ? 'Period' : key === '/' ? 'Slash' : key
        const index = leadIndex(code, offset)
        assert.equal(index, (row + offset) * 8 + col)
        reachable.add(index)
        for (const fret of positions) assert.ok(fret + (index % 8) <= 17)
      }
    }
    for (const key of [
      stringSwitch,
      'G',
      'H',
      'T',
      'Y',
      'B',
      'N',
      'BracketLeft',
      'BracketRight',
      'Space',
      'ShiftLeft',
    ])
      assert.equal(leadIndex(key, offset), -1)
  }
  assert.equal(reachable.size, 48)
  assert.equal(leadIndex('9', 0), 6)
  assert.equal(leadIndex('F', 0), 19)
  assert.equal(leadIndex('J', 0), 20)
})

test('a held stroke repeats a four-beat pattern at the requested tempo from either direction', () => {
  for (const [pattern, { beats }] of rhythms.entries()) {
    for (const bpm of [40, 96, 240]) {
      for (let i = 0; i < beats.length * 3; i++) {
        const down = rhythmStep(pattern, i, 'down', bpm)
        const up = rhythmStep(pattern, i, 'up', bpm)
        const next = rhythmStep(pattern, i + 1, 'down', bpm)
        assert.notEqual(down.direction, up.direction)
        assert.equal(down.offset, up.offset)
        assert.ok(Math.abs(down.offset + down.gap - next.offset) < 1e-9)
        assert.ok(down.strength > 0 && down.strength <= 1)
        if (i % beats.length === 0) {
          assert.equal(down.direction, 'down')
          assert.equal(down.offset, ((i / beats.length) * 240) / bpm)
        }
      }
    }
  }
})
test('rhythms have distinct accents, rests, swing, and a same-direction option', () => {
  const pattern = (n: number) => rhythms[n].beats.map((_, i) => rhythmStep(n, i, 'down', 60))
  assert.deepEqual(
    pattern(0).map((x) => x.offset),
    [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5],
  )
  assert.ok(pattern(0)[0].strength > pattern(0)[1].strength)
  assert.deepEqual(
    pattern(1).map((x) => x.offset),
    [0, 1, 1.5, 2.5, 3, 3.5],
  )
  assert.ok(Math.abs(pattern(2)[1].offset - 2 / 3) < 1e-9)
  assert.ok(pattern(3).every((x) => x.direction === 'down' && x.gap === 1))
})

test('arpeggios follow the chord and omit muted strings and duplicated turning points', () => {
  const c = stringsFor(defaultBanks[0][0])
  assert.deepEqual(
    arpeggio(c, 0).map((i) => c[i]),
    [48, 55, 60, 55, 64, 55, 60, 55],
  )
  assert.deepEqual(arpeggio(c, 1), [1, 2, 3, 4, 5])
  assert.deepEqual(arpeggio(c, 2), [5, 4, 3, 2, 1])
  assert.deepEqual(arpeggio(c, 3), [1, 2, 3, 4, 5, 4, 3, 2])
  for (const root of roots.keys())
    for (const quality of qualities) {
      const notes = stringsFor({ root, quality })
      for (const index of arpPatterns.keys()) {
        const pattern = arpeggio(notes, index)
        assert.ok(pattern.length >= 3)
        assert.ok(pattern.every((s, i) => notes[s] >= 0 && s !== pattern[(i + 1) % pattern.length]))
      }
    }
})

function bar(name: string, dynamics = 1) {
  const pattern = rhythms.findIndex((r) => r.name === name)
  const strings = stringsFor(defaultBanks[0][0])
  return rhythms[pattern].beats.map((_, index) => {
    const step = rhythmStep(pattern, index, 'down', 96)
    const hits = stroke(strings, step.direction, 0.74, 14, step, dynamics)
    return { ...step, hits, notes: hits.map((hit) => strings[hit.string]) }
  })
}
test('accents affect velocity, the pick travel and the strings touched, with no drift', () => {
  const normal = bar('8비트')
  const soft = bar('8비트', 0)
  const strong = bar('8비트', 2)
  assert.deepEqual(normal[0].notes, [48, 52, 55, 60, 64])
  assert.deepEqual(normal[1].notes, [64, 60])
  assert.deepEqual(normal[3].notes, [64, 60, 55])
  assert.ok(normal[0].hits[0].velocity > 1.7 * normal[1].hits[0].velocity)
  assert.ok(soft[1].hits[0].velocity > normal[1].hits[0].velocity)
  assert.ok(strong[1].hits[0].velocity < normal[1].hits[0].velocity)
  assert.deepEqual(
    normal.map((n) => n.offset),
    strong.map((n) => n.offset),
  )
  assert.ok(normal[0].hits.at(-1)!.delay > normal[1].hits.at(-1)!.delay)
})
test('reggae clips offbeat chords, funk leaves sixteenth rests, country alternates root and fifth', () => {
  const reggae = bar('레게')
  assert.ok(reggae.every((step, i) => step.touch === (i % 2 ? 'chop' : 'mute')))
  assert.ok(reggae.flatMap((s) => s.hits).every((h) => h.duration && h.duration <= 132))
  const funk = bar('16비트 펑크')
  assert.ok(funk.some((s) => s.gap === 60 / 96 / 4))
  assert.ok(funk.some((s) => s.gap > 60 / 96 / 4))
  const country = bar('컨트리')
  assert.deepEqual(country[0].notes, [48])
  assert.deepEqual(country[3].notes, [55])
})
test('at 240 BPM even the slowest sweep finishes before the next stroke', () => {
  for (const [pattern, rhythm] of rhythms.entries()) {
    assert.equal(rhythm.beats.length, rhythm.touches.length)
    assert.equal(rhythm.beats.length, rhythm.directions.length)
    assert.equal(rhythm.beats.length, rhythm.accents.length)
    for (const first of ['down', 'up'] as const) {
      for (const chord of [...defaultBanks.flat(), { root: 9, quality: '5' as const }]) {
        const notes = stringsFor(chord)
        for (const i of rhythm.beats.keys()) {
          const s = rhythmStep(pattern, i, first, 240)
          const hits = stroke(notes, s.direction, 1, 34, s, 2)
          assert.equal(hits[0].delay, 0)
          hits.forEach((h, j) => {
            assert.ok(h.velocity > 0 && h.velocity <= 1 && notes[h.string] >= 0)
            if (j) assert.ok(h.delay > hits[j - 1].delay)
            assert.ok(h.delay + 24 < s.gap * 1000)
            if (h.duration) assert.ok(h.delay + h.duration < s.gap * 1000)
          })
        }
      }
    }
  }
})

test('three chord rows share twelve slots and leave both stroke keys and the arpeggio free', () => {
  const standard = chordLayout(false)
  const left = chordLayout(true)
  assert.equal(standard.map((x) => x.key).join(''), 'ASDFGHJKCVBN')
  assert.equal(left.map((x) => x.key).join(''), 'QWERASDFZXCV')
  assert.deepEqual(left.slice(4, 8), standard.slice(0, 4))
  for (const enabled of [false, true]) {
    const layout = chordLayout(enabled)
    assert.equal(new Set([...layout.map((x) => x.key), ...strokeKeys(enabled), 'L']).size, 15)
    assert.deepEqual(new Set(layout.map((x) => x.slot)), new Set(defaultBanks[0].keys()))
  }
  assert.deepEqual(
    left.map((x) => x.slot),
    [4, 5, 6, 7, 0, 1, 2, 3, 8, 9, 10, 11],
  )
  assert.deepEqual(
    left.map((x) => chordName(defaultBanks[0][x.slot])),
    ['Dm', 'Em', 'D', 'E', 'C', 'G', 'Am', 'F', 'A', 'Bm', 'F♯m', 'B♭'],
  )
  assert.deepEqual(
    left.map((x) => chordName(defaultBanks[1][x.slot])),
    ['Dm7', 'Em7', 'D7', 'E7', 'Cmaj7', 'G7', 'Am7', 'Fmaj7', 'A7', 'Bm7', 'F♯m7', 'B♭maj7'],
  )
})

test('legacy eight-pad banks keep edits, fill missing slots, and restore new edits', () => {
  const old = defaultBanks.map((bank) => bank.slice(0, 8))
  old[0][5] = { root: 8, quality: 'sus4' }
  old[1][7] = { root: 3, quality: 'maj7' }
  const migrated = restoreBanks(old)
  migrated.forEach((bank, i) => {
    assert.deepEqual(bank.slice(0, 8), old[i])
    assert.deepEqual(bank.slice(8), defaultBanks[i].slice(8))
  })
  migrated[1][11] = { root: 2, quality: '5' }
  assert.deepEqual(restoreBanks(migrated), migrated)
})

const intervals = {
  '': [0, 4, 7],
  m: [0, 3, 7],
  '7': [0, 4, 7, 10],
  maj7: [0, 4, 7, 11],
  m7: [0, 3, 7, 10],
  sus2: [0, 2, 7],
  sus4: [0, 5, 7],
  '5': [0, 7],
}
test('all 96 chord shapes retain the root bass and chord tones across all capo settings', () => {
  for (const root of roots.keys())
    for (const quality of qualities)
      for (let capo = 0; capo <= 7; capo++) {
        const chord = { root, quality }
        const strings = stringsFor(chord, capo)
        const sounding = strings.filter((n) => n >= 0)
        const label = chordName(chord, capo)
        assert.equal(strings.length, 6)
        assert.equal(sounding[0] % 12, (root + capo) % 12, label)
        assert.deepEqual(
          new Set(sounding.map((n) => (n - root - capo) % 12)),
          new Set(intervals[quality]),
          label,
        )
        assert.ok(
          strings.every((n, i) => n === -1 || (n >= tuning[i] + capo && n <= tuning[i] + capo + 12)),
          label,
        )
      }
})
test('the four default seventh voicings play the demo guitar part', () => {
  const notes = demoProject().notes.filter((n) => n.track === 'guitar')
  ;[3, 5, 4, 0].forEach((slot, bar) => {
    const expected = notes.filter((n) => n.start >= 4 * bar && n.start < 4 * bar + 0.2).map((n) => n.midi)
    assert.deepEqual(
      stringsFor(defaultBanks[1][slot]).filter((n) => n >= 0),
      expected,
    )
  })
})
test('strums skip silent strings, reverse on upstroke and separate bass from treble', () => {
  const strings = stringsFor(defaultBanks[0][0])
  const notes = (motion: Parameters<typeof stroke>[1]) =>
    stroke(strings, motion, 0.74, 14).map((h) => strings[h.string])
  assert.deepEqual(notes('down'), [48, 52, 55, 60, 64])
  assert.deepEqual(notes('up'), [64, 60, 55, 52, 48])
  assert.deepEqual(notes('bass'), [48])
  assert.deepEqual(notes('treble'), [55, 60, 64])
})
test('accent, upstroke and speed change timing without collapsing consecutive attacks', () => {
  const g = stringsFor(defaultBanks[0][1])
  const down = stroke(g, 'down', 0.74, 14)
  const up = stroke(g, 'up', 0.74, 14)
  const fast = stroke(g, 'down', 1, 7)
  const slow = stroke(g, 'down', 0.74, 34)
  for (const hits of [down, up, fast, slow]) {
    assert.equal(hits[0].delay, 0)
    assert.ok(
      hits.every((h, i) => h.velocity > 0 && h.velocity <= 1 && (i === 0 || h.delay > hits[i - 1].delay)),
    )
  }
  assert.ok(slow[5].delay > down[5].delay && down[5].delay > up[5].delay && up[5].delay > fast[5].delay)
})
