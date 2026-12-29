import test from 'node:test'
import assert from 'node:assert/strict'
import {
  chromaticKeys,
  defaultPianoChords,
  nextChordIndex,
  pianoPads,
  progressions,
  melodyKeys,
  clampOctave,
  easyKeys,
  holdKeys,
  naturalRows,
  octaveShortcuts,
  pianoKey,
  blackKeys,
  resolveBindings,
  handShifts,
  octaves,
  scaleKeys,
  splitScaleKeys,
  scales,
} from '../src/piano'
import { restoreChords, roots, qualities } from '../src/chords'

const accompaniment = pianoPads(false)
const chordRow = pianoPads(true)

test('C major starts on Q, A, Z at C5, C4, C3 and includes the next tonic', () => {
  const rows = scaleKeys(0, 0)
  assert.deepEqual(
    rows.map((row) => row.map((p) => p.key).join('')),
    ['QWERUIOP', 'ASDFJKL;', 'ZXCVM,./'],
  )
  assert.deepEqual(
    rows.map((row) => row.map((p) => p.midi)),
    [
      [72, 74, 76, 77, 79, 81, 83, 84],
      [60, 62, 64, 65, 67, 69, 71, 72],
      [48, 50, 52, 53, 55, 57, 59, 60],
    ],
  )
})

test('split C major starts the bottom right row at C4 and ends the top left row there', () => {
  const rows = splitScaleKeys(0, 0)
  assert.deepEqual(rows[2].slice(4), [
    { key: 'M', midi: 60 },
    { key: ',', midi: 62 },
    { key: '.', midi: 64 },
    { key: '/', midi: 65 },
  ])
  assert.deepEqual(
    rows.map((row) => row.map((pad) => pad.midi)),
    [
      [55, 57, 59, 60, 74, 76, 77, 79],
      [48, 50, 52, 53, 67, 69, 71, 72],
      [41, 43, 45, 47, 60, 62, 64, 65],
    ],
  )
})

test('split hands share only the tonic across scales and octave changes', () => {
  for (const index of scales.keys()) {
    for (const octave of octaves) {
      const rows = splitScaleKeys(index, octave)
      assert.deepEqual(
        rows.map((row) => row.map((pad) => pad.key).join('')),
        naturalRows,
      )
      const tonic = scales[index].root + 12 * octave
      const ascending = [...rows].reverse()
      const left = ascending.flatMap((row) => row.slice(0, 4).map((pad) => pad.midi))
      const right = ascending.flatMap((row) => row.slice(4).map((pad) => pad.midi))
      assert.equal(left.at(-1), tonic)
      assert.equal(right[0], tonic)
      assert.deepEqual(
        left.filter((n) => right.includes(n)),
        [tonic],
      )
      for (const hand of [left, right]) {
        assert.ok(hand.every((n, i) => !i || n > hand[i - 1]))
      }
      const shifted = splitScaleKeys(index, octave, [-1, 1])
      rows.forEach((row, line) => {
        row.forEach(({ midi }, col) => {
          assert.equal(shifted[line][col].midi, midi + (col < 4 ? -1 : 1))
        })
      })
    }
  }
})

test('all scales retain both index fingers across octave and semitone changes', () => {
  assert.equal(clampOctave(-4), -3)
  assert.equal(clampOctave(3), 2)
  for (const [index, scale] of scales.entries()) {
    const original = scaleKeys(index, 0)
    assert.deepEqual(
      original.map((row) => row[3].key + row[4].key),
      ['RU', 'FJ', 'VM'],
    )
    for (const row of original) {
      assert.equal(row.length, scale.steps.length + 1)
      assert.equal(row.at(-1)!.midi - row[0].midi, 12)
    }
    for (const octave of octaves) {
      for (const shift of [-1, 0, 1] as const) {
        const expected = original.flat().map(({ key, midi }) => ({ key, midi: midi + 12 * octave + shift }))
        assert.deepEqual(scaleKeys(index, octave, [shift, shift]).flat(), expected)
        assert.ok(expected.every(({ key, midi }) => key && midi >= 0 && midi <= 127))
      }
    }
  }
})

test('punctuation plays notes in the grid and switches octaves on the classic keyboard', () => {
  assert.deepEqual(['Comma', 'Period', 'Slash'].map(pianoKey), octaveShortcuts.keyboard)
  assert.deepEqual(octaveShortcuts.grid, ['T', 'Y', 'B'])
  for (const [keys, controls] of [
    [
      naturalRows.join('') +
        blackKeys(0)
          .map((p) => p.key)
          .join(''),
      'TYBGH',
    ],
    [chromaticKeys, octaveShortcuts.keyboard.join('')],
    [easyKeys, octaveShortcuts.keyboard.join('')],
  ]) {
    assert.equal(new Set(keys).size, keys.length)
    for (const key of keys) {
      assert.ok(!Object.hasOwn(holdKeys, key))
      assert.ok(!(controls + '[]1').includes(key))
    }
  }
})

test('number row plays the five middle black keys and follows octave movement', () => {
  for (const octave of octaves) {
    const keys = blackKeys(octave)
    assert.equal(keys.map((p) => p.key).join(''), '34890')
    assert.equal([13, 15, 18, 20, 22].map((i) => chromaticKeys[i]).join(''), '34890')
    assert.deepEqual(
      keys.map((p) => p.midi),
      [61, 63, 66, 68, 70].map((n) => n + 12 * octave),
    )
    const pads = [...scaleKeys(0, octave).flat(), ...keys]
    assert.deepEqual(
      [...'A4J'].map((key) => pads.find((p) => p.key === key)?.midi),
      [60, 63, 67].map((n) => n + 12 * octave),
    )
  }
})

test('saved octave shortcuts leave all five black keys playable', () => {
  assert.deepEqual(resolveBindings(['8', '0']), ['5', '7'])
  assert.deepEqual(resolveBindings(['ArrowDown', '9']), ['ArrowDown', '6'])
  assert.deepEqual(resolveBindings(['off', 'off']), ['off', 'off'])
  assert.deepEqual(resolveBindings(['3', '4']), ['AltLeft', 'AltRight'])
})

test('bottom row plays eight chords with C G Am F under the left hand', () => {
  assert.equal(chordRow.map((c) => c.key).join(''), 'ZXCVM,./')
  assert.deepEqual(
    chordRow.map((c) => c.name),
    ['C', 'G', 'Am', 'F', 'Dm', 'Em', 'D', 'E'],
  )
  assert.deepEqual(
    chordRow.slice(0, 4).map((c) => c.notes),
    [
      [48, 52, 55],
      [43, 47, 50],
      [45, 48, 52],
      [41, 45, 48],
    ],
  )
  assert.equal(accompaniment.map((c) => c.key).join(''), 'QWERASDFZXCV')
  for (const { notes } of accompaniment) {
    assert.ok(notes.length >= 3 && notes.every((n, i) => n < 60 && (!i || n > notes[i - 1])))
  }
})
test('2 cycles through four slots, follows manual chords and starts over after a fill', () => {
  for (const bank of [chordRow, accompaniment]) {
    let selected = -1
    for (const name of ['C', 'G', 'Am', 'F', 'C']) {
      selected = nextChordIndex(bank, selected)
      assert.equal(bank[selected].name, name)
    }
    for (const [i, pad] of bank.entries()) {
      assert.equal(bank[nextChordIndex(bank, i)].slot, pad.slot < 4 ? (pad.slot + 1) % 4 : 0)
    }
  }
})

test('both layouts play the same edited progression and preserve the remaining slots', () => {
  for (const preset of progressions) {
    const chords = restoreChords(preset, defaultPianoChords)
    const row = pianoPads(true, chords)
    const split = pianoPads(false, chords)
    assert.deepEqual(row.slice(4), chordRow.slice(4))
    for (const pad of row) {
      const match = split.find((c) => c.slot === pad.slot)!
      assert.equal(match.name, pad.name)
      assert.deepEqual(match.notes, pad.notes)
    }
  }
  const restored = restoreChords(
    [
      { root: 10, quality: 'm7' },
      { root: 12, quality: '' },
      { root: 0, quality: 'bad' },
    ],
    defaultPianoChords,
  )
  assert.deepEqual(restored.slice(1), defaultPianoChords.slice(1))
  const first = pianoPads(true, restored)[0]
  assert.equal(first.name, 'B♭m7')
  assert.deepEqual(first.notes, [46, 49, 53, 56])
  for (const root of roots.keys()) {
    for (const quality of qualities) {
      const { notes } = pianoPads(true, [{ root, quality }, ...restored.slice(1)])[0]
      assert.equal(notes[0] % 12, root)
      assert.ok(notes.every((n, i) => n >= 41 && n <= 64 && (!i || n > notes[i - 1])))
    }
  }
})

test('split melody ascends across rows with middle C at J and never conflicts with chord keys', () => {
  const middle = melodyKeys(0, 0)
  assert.equal(middle[2].map((n) => n.key).join(''), 'M,./')
  assert.deepEqual(
    middle.map((row) => row.map((n) => n.midi)),
    [
      [67, 69, 71, 72],
      [60, 62, 64, 65],
      [53, 55, 57, 59],
    ],
  )
  for (const i of scales.keys()) {
    for (const octave of octaves) {
      const rows = melodyKeys(i, octave, 1)
      const ascending = [...rows].reverse().flat()
      assert.equal(rows[1][0].midi, scales[i].root + 12 * octave + 1)
      assert.ok(
        ascending.every(({ midi }, j) => midi >= 0 && midi <= 127 && (!j || midi > ascending[j - 1].midi)),
      )
      for (const [chords, melody] of [
        [accompaniment, rows.flat()],
        [chordRow, scaleKeys(i, octave).slice(0, 2).flat()],
      ] as const) {
        const keys = [...chords, ...melody, ...blackKeys(octave)].map((n) => n.key)
        assert.equal(keys.length, new Set(keys).size)
        assert.ok(keys.every((k) => !'TYBGH12'.includes(k) && !Object.hasOwn(holdKeys, k)))
      }
    }
  }
})

test('G sharpens the right hand and H the left in both three-row layouts', () => {
  for (const i of scales.keys()) {
    for (const layout of [scaleKeys, splitScaleKeys]) {
      for (const key of ['G', 'H'] as const) {
        const rows = layout(i, 0, handShifts({ held: key }, 0))
        layout(i, 0).forEach((row, line) =>
          row.forEach(({ midi }, col) => {
            const raised = key === 'G' ? col >= 4 : col < 4
            assert.equal(rows[line][col].midi, midi + Number(raised))
          }),
        )
      }
    }
  }
})

test('chord and melody mode keeps H on the melody and reserves G for chord hold', () => {
  assert.deepEqual(handShifts({ pointer2: 'H' }, -1, true), [0, 1])
  assert.deepEqual(handShifts({ G: 'G' }, -1, true), [0, -1])
})

test('keyboard, pointer and temporary both-hand modifiers combine without stacking', () => {
  assert.deepEqual(handShifts({ G: 'G', H: 'H' }, 0), [1, 1])
  assert.deepEqual(handShifts({ G: 'G', pointer3: 'G' }, -1), [-1, 1])
  assert.deepEqual(handShifts({ pointer2: 'H' }, -1), [1, -1])
  assert.deepEqual(handShifts({ G: 'G', '1': '1' }, 0), [1, 1])
  assert.deepEqual(handShifts({ '1': '1' }, 0), [1, 1])
  assert.deepEqual(handShifts({}, -1), [-1, -1])
})
