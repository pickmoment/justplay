import { emptyProject, uid } from './project'
import type { Track } from './types'

// The first pitch doubles as the bass note in two-hand arrangements.
const chords = {
  C: [48, 55, 64],
  Dm: [50, 57, 65],
  F: [53, 57, 60],
  G: [55, 59, 62],
  'Bb/D': [50, 53, 58],
}
type Chord = keyof typeof chords
type Bar = [melody: string, first: Chord, second?: Chord]
type Song = {
  name: string
  focus: string
  bpm: number
  bars: Bar[]
  stage: number
  twoHands: boolean
  beats?: 3 | 4
  pickup?: string
  accompaniment?: 'alternate'
}

// Equal subdivisions per bar. Pickups use half beats. '-' sustains, '.' rests.
const pitches: Record<string, number> = {
  C: 60,
  D: 62,
  E: 64,
  F: 65,
  G: 67,
  A: 69,
  T: 70, // B♭
  B: 71,
  c: 72,
}
const star: Bar[] = [
  ['CCGG', 'C'],
  ['AAG-', 'F', 'C'],
  ['FFEE', 'F', 'C'],
  ['DDC-', 'G', 'C'],
]
const bridge: Bar[] = [
  ['GGFF', 'C', 'F'],
  ['EED-', 'C', 'G'],
]
export const practiceStages = ['기초', '양손 연주', '검은건반', '왼손 반주']
export const practiceSongs: Song[] = [
  {
    stage: 0,
    twoHands: false,
    name: '작은별',
    focus: '도에서 솔로 건너뛰기',
    bpm: 72,
    bars: [...star, ...bridge, ...bridge, ...star],
  },
  {
    stage: 1,
    twoHands: true,
    name: '성자들의 행진',
    focus: '여린박으로 시작해 첫 박에 왼손 얹기',
    bpm: 84,
    pickup: 'C-E-F-',
    bars: [
      ['G---', 'C'],
      ['.CEF', 'C'],
      ['G---', 'C'],
      ['.CEF', 'C'],
      ['G-E-', 'C'],
      ['C-E-', 'C'],
      ['D---', 'G'],
      ['.-EE', 'G'],
      ['D-C-', 'C'],
      ['C-E-', 'C'],
      ['G-G-', 'C'],
      ['F---', 'F'],
      ['.-EF', 'F'],
      ['G-EC', 'C'],
      ['D---', 'G'],
      ['C---', 'C'],
    ],
  },
  {
    stage: 2,
    twoHands: true,
    name: '생일 축하합니다',
    focus: '높은 도에서 내려와 시♭(라♯) 두 번 치기',
    bpm: 82,
    beats: 3,
    pickup: 'CC',
    bars: [
      ['DCF', 'F'],
      ['E---CC', 'C'],
      ['DCG', 'C'],
      ['F---CC', 'F'],
      ['cAF', 'F'],
      ['E-D-TT', 'Bb/D'],
      ['AFG', 'F'],
      ['F--', 'F'],
    ],
  },
  {
    stage: 3,
    twoHands: true,
    name: '브람스 자장가',
    focus: '오른손을 길게 누른 채 왼손 두 음 번갈아 치기',
    bpm: 72,
    beats: 3,
    pickup: 'EE',
    accompaniment: 'alternate',
    bars: [
      ['G---EE', 'C'],
      ['G---EG', 'C'],
      ['c-BAA-', 'F'],
      ['G---DE', 'C'],
      ['F---DE', 'G'],
      ['F---DF', 'G'],
      ['B-AGB-', 'G'],
      ['c---CC', 'C'],
      ['c-AGF-', 'F'],
      ['G---EC', 'C'],
      ['FGAGF-', 'Dm'],
      ['E---CC', 'C'],
      ['c-AGF-', 'F'],
      ['G---EC', 'C'],
      ['FGE-D-', 'G'],
      ['C--', 'C'],
    ],
  },
]

export function practiceProject(song: Song) {
  const beats = song.beats ?? 4
  const measures = song.bars.length + 1
  const project = { ...emptyProject(song.name), meter: beats === 3 ? { beats, measures } : undefined }
  project.bpm = song.bpm
  // Studio stores four-beat blocks even when the score is in triple time.
  project.bars = Math.ceil((measures * beats) / 4)
  function add(track: Track, midi: number, start: number, duration: number, velocity: number) {
    project.notes.push({ id: uid(), track, midi, start, duration, velocity })
  }
  function phrase(melody: string, start: number, step: number) {
    for (let i = 0; i < melody.length;) {
      const onset = i++
      while (melody[i] === '-') i++
      if (melody[onset] === '.') continue
      const length = i - onset
      add('piano', pitches[melody[onset]], start + onset * step, length * step - 0.07, onset ? 0.7 : 0.8)
    }
  }
  const intro = beats - (song.pickup?.length ?? 0) / 2
  for (let beat = 0; beat < intro; beat++) add('drums', 42, beat, 0.15, beat === 0 ? 0.74 : 0.52)
  if (song.pickup) phrase(song.pickup, intro, 0.5)
  song.bars.forEach(([melody, first, second = first], bar) => {
    const start = (bar + 1) * beats
    const style = song.accompaniment
    const last = bar === song.bars.length - 1
    phrase(melody, start, beats / melody.length)
    const changes = beats === 3 ? [first] : [first, second]
    for (const [half, chord] of changes.entries()) {
      const at = start + half * 2
      const [low, middle, high] = chords[chord]
      const third = low + (chord.endsWith('m') ? 3 : 4)
      if (style && last) {
        if (half === 0) {
          add('piano', low, at, beats - 0.1, 0.56)
          add('piano', third, at, beats - 0.1, 0.45)
        }
        continue
      }
      if (style === 'alternate') {
        add('piano', low, at, 0.92, 0.57)
        add('piano', third, at + 1, 0.82, 0.43)
        add('piano', low, at + 2, 0.82, 0.43)
        continue
      }
      if (song.twoHands) {
        if (half === 0 || second !== first) add('piano', low, at, first === second ? beats - 0.1 : 1.9, 0.56)
      } else {
        add('guitar', low, at, 1.8, 0.42)
      }
      add('guitar', middle, at + (beats === 3 || !song.twoHands ? 1 : 0), 0.88, 0.34)
      add('guitar', high, at + (beats === 3 ? 2 : 1), 0.88, 0.31)
    }
  })
  return project
}
