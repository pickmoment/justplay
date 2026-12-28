import { emptyProject, uid } from './project'
import type { Track } from './types'

// The first pitch doubles as the bass note in two-hand arrangements.
const chords = {
  C: [48, 55, 64],
  Dm: [50, 57, 65],
  Em: [52, 59, 67],
  F: [53, 57, 60],
  G: [55, 59, 62],
  'G7/F': [53, 59, 62],
  Am: [57, 60, 64],
  D: [50, 57, 66],
  'A/E': [52, 57, 61],
  E: [52, 59, 68],
  'Bb/D': [50, 53, 58],
}
type Chord = keyof typeof chords
type Bar = [melody: string, first: Chord, second?: Chord]
type Song = {
  name: string
  focus: string
  bpm: number
  bars: Bar[]
  twoHands?: boolean
  beats?: 3 | 4
  pickup?: string
  accompaniment?: 'alternate' | 'waltz' | 'pairs' | 'solo'
}

// Equal subdivisions per bar. Pickups use half beats. '-' sustains, '.' rests.
const pitches: Record<string, number> = {
  '4': 53,
  '5': 55,
  '6': 57,
  '7': 59,
  C: 60,
  Z: 61, // C♯
  D: 62,
  E: 64,
  F: 65,
  X: 66, // F♯
  G: 67,
  Y: 68, // G♯
  A: 69,
  T: 70, // B♭
  B: 71,
  c: 72,
  d: 74,
  x: 75, // D♯
  e: 76,
  f: 77,
  y: 78, // F♯
  g: 79,
  a: 81,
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
const bells: Bar[] = [
  ['EEE-', 'C'],
  ['EEE-', 'C'],
  ['EGCD', 'C'],
  ['E---', 'C'],
]
const canon: Bar[] = [
  ['e-d-', 'C', 'G'],
  ['c-B-', 'Am', 'Em'],
  ['A-G-', 'F', 'C'],
  ['A-B-', 'F', 'G'],
  ['c-B-', 'C', 'G'],
  ['A-G-', 'Am', 'Em'],
  ['F-E-', 'F', 'C'],
  ['F-D-', 'F', 'G'],
  ['C---', 'C'],
]

const basics: Song[] = [
  {
    name: '비행기',
    focus: '네 키로 시작하기',
    bpm: 68,
    bars: [
      ['EDCD', 'C'],
      ['EEE-', 'C'],
      ['DDD-', 'G'],
      ['EGG-', 'C'],
      ['EDCD', 'C'],
      ['EEE-', 'C'],
      ['DDED', 'G'],
      ['C---', 'C'],
    ],
  },
  {
    name: '나비야',
    focus: '같은 음을 고르게 치기',
    bpm: 76,
    bars: [
      ['GEE-', 'C'],
      ['FDD-', 'G'],
      ['CDEF', 'C', 'Dm'],
      ['GGG-', 'C'],
      ['GEEE', 'C'],
      ['FDD-', 'G'],
      ['CEGG', 'C'],
      ['EEE-', 'C'],
      ['DDDD', 'G'],
      ['DEF-', 'Dm'],
      ['EEEE', 'C'],
      ['EFG-', 'C'],
      ['GEE-', 'C'],
      ['FDD-', 'G'],
      ['CEGG', 'C'],
      ['EEE-', 'C'],
    ],
  },
  {
    name: '작은별',
    focus: '도에서 솔로 건너뛰기',
    bpm: 72,
    bars: [...star, ...bridge, ...bridge, ...star],
  },
  {
    name: '환희의 송가',
    focus: '한 음씩 오르내리며 점음표 익히기',
    bpm: 74,
    bars: [
      ['EEFG', 'C', 'G'],
      ['GFED', 'G', 'C'],
      ['CCDE', 'C', 'G'],
      ['E--DD---', 'C', 'G'],
      ['EEFG', 'C', 'G'],
      ['GFED', 'G', 'C'],
      ['CCDE', 'C', 'G'],
      ['D--CC---', 'G', 'C'],
    ],
  },
  {
    name: '런던 브리지',
    focus: '긴 음 뒤에 짧은 음 붙이기',
    bpm: 78,
    bars: [
      ['G--AG-F-', 'C', 'G'],
      ['EFG-', 'C'],
      ['DEF-', 'Dm'],
      ['EFG-', 'C'],
      ['G--AG-F-', 'C', 'G'],
      ['EFG-', 'C'],
      ['D-G-', 'G'],
      ['E-C-', 'C'],
    ],
  },
  {
    name: '징글벨',
    focus: '후렴에서 짧은 음과 긴 음 섞기',
    bpm: 88,
    bars: [
      ...bells,
      ['FFFF', 'F'],
      ['FEEE', 'F', 'C'],
      ['EDDE', 'C', 'G'],
      ['D-G-', 'G'],
      ...bells,
      ['FFFF', 'F'],
      ['FEEE', 'F', 'C'],
      ['GGFD', 'G'],
      ['C---', 'C'],
    ],
  },
  {
    name: '프레르 자크',
    focus: '윗줄에서 빠른 네 음 연결하기',
    bpm: 66,
    bars: [
      ['cdec', 'C'],
      ['cdec', 'C'],
      ['efg-', 'C'],
      ['efg-', 'C'],
      ['gagfe-c-', 'F', 'C'],
      ['gagfe-c-', 'F', 'C'],
      ['cGc-', 'C'],
      ['cGc-', 'G', 'C'],
    ],
  },
  {
    name: '캐논',
    focus: '낮은 음과 주제 선율을 함께 치기',
    bpm: 64,
    twoHands: true,
    bars: canon,
  },
]

const hands: Song[] = [
  {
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
    name: '어메이징 그레이스',
    focus: '세 박을 세며 긴 음 위에 저음 바꾸기',
    bpm: 70,
    beats: 3,
    pickup: '5-',
    bars: [
      ['C---EC', 'C'],
      ['E-D', 'C'],
      ['C-6', 'F'],
      ['5-5', 'C'],
      ['C---EC', 'C'],
      ['E---DE', 'C'],
      ['G--', 'G'],
      ['.-G', 'G'],
      ['E---GE', 'C'],
      ['C-5', 'C'],
      ['6---C6', 'F'],
      ['5-5', 'C'],
      ['C---EC', 'C'],
      ['E-D', 'G'],
      ['C--', 'C'],
    ],
  },
  {
    name: '고요한 밤',
    focus: '점음표의 긴 호흡과 높은 음 연결하기',
    bpm: 76,
    beats: 3,
    bars: [
      ['G--AG-', 'C'],
      ['E--', 'C'],
      ['G--AG-', 'C'],
      ['E--', 'C'],
      ['d-d', 'G'],
      ['B--', 'G'],
      ['c-c', 'C'],
      ['G--', 'C'],
      ['A-A', 'F'],
      ['c--BA-', 'F'],
      ['G--AG-', 'C'],
      ['E--', 'C'],
      ['A-A', 'F'],
      ['c--BA-', 'F'],
      ['G--AG-', 'C'],
      ['E--', 'C'],
      ['d-d', 'G'],
      ['f--dB-', 'G'],
      ['c--', 'C'],
      ['e--', 'Am'],
      ['c-G', 'C'],
      ['E--DF-', 'G'],
      ['C--', 'C'],
    ],
  },
  {
    name: '기쁘다 구주 오셨네',
    focus: '한 옥타브를 내려오며 두 박마다 저음 바꾸기',
    bpm: 72,
    bars: [
      ['c---B-AG', 'C', 'G'],
      ['F--ED-C-', 'F', 'C'],
      ['G--AA--B', 'C', 'Dm'],
      ['B-c-c---', 'G', 'C'],
      ['cBAGG-F-', 'C', 'G'],
      ['E---cBAG', 'C'],
      ['G-F-E---', 'G', 'C'],
      ['EEEEEFG-', 'C'],
      ['FEDDDEF-', 'G'],
      ['E-D-C-c-', 'C'],
      ['A-G-F-E-', 'F', 'C'],
      ['F-E-D---', 'F', 'G'],
      ['C---', 'C'],
    ],
  },
]

const accidentals: Song[] = [
  {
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
    name: '미뉴에트 G장조',
    focus: '파♯에서 솔로 이어 가며 세 박 유지하기',
    bpm: 78,
    beats: 3,
    bars: [
      ['d-GABc', 'G'],
      ['dGG', 'G'],
      ['e-cdey', 'C'],
      ['gGG', 'G'],
      ['c-dcBA', 'C'],
      ['B-cBAG', 'G'],
      ['X-GABG', 'D'],
      ['A--', 'D'],
      ['d-GABc', 'G'],
      ['dGG', 'G'],
      ['e-cdey', 'C'],
      ['gGG', 'G'],
      ['c-dcBA', 'C'],
      ['B-cBAG', 'G'],
      ['A-BAGX', 'D'],
      ['G--', 'G'],
    ],
  },
  {
    name: '엘리제를 위하여',
    focus: '라와 솔♯을 번갈아 치고 낮은 레로 이동하기',
    bpm: 84,
    beats: 3,
    pickup: 'AY',
    bars: [
      ['AYAEGF', 'A/E'],
      ['D--46D', 'Dm'],
      ['E--6ZE', 'A/E'],
      ['F--6AY', 'Dm'],
      ['AYAEGF', 'A/E'],
      ['D--46D', 'Dm'],
      ['E--6FE', 'A/E'],
      ['D--', 'Dm'],
    ],
  },
  {
    name: '터키 행진곡',
    focus: '반음으로 꾸민 네 음을 빠르게 묶어 치기',
    bpm: 94,
    bars: [
      ['BAYAc---', 'Am'],
      ['dcBce---', 'Am'],
      ['fexeBAYA', 'E', 'Am'],
      ['BAYAc---', 'Am'],
      ['AcBABcBA', 'Am'],
      ['BcBAY-E-', 'E'],
      ['BAYAc---', 'Am'],
      ['dcBce---', 'Am'],
      ['fexeBAYA', 'E', 'Am'],
      ['BAYAc---', 'Am'],
      ['AcBAcBAY', 'Am', 'E'],
      ['A---', 'Am'],
    ],
  },
]

const accompaniment: Song[] = [
  {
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
  {
    name: '그린슬리브스',
    focus: '왼손으로 첫 박의 저음과 두 번의 화음 잇기',
    bpm: 86,
    beats: 3,
    pickup: 'A-',
    accompaniment: 'waltz',
    bars: [
      ['c--de-', 'Am'],
      ['f-e-d-', 'F'],
      ['B--GA-', 'G'],
      ['B-c-B-', 'Em'],
      ['A--FE-', 'F'],
      ['F-G-A-', 'Dm'],
      ['Y--EF-', 'E'],
      ['Y---A-', 'E'],
      ['c--de-', 'Am'],
      ['f-e-d-', 'F'],
      ['B--GA-', 'G'],
      ['B-c-B-', 'Em'],
      ['A--Bc-', 'Am'],
      ['B-A-Y-', 'E'],
      ['A--', 'Am'],
    ],
  },
  {
    name: '올드 랭 사인',
    focus: '왼손 화음 두 음과 오른손 선율 함께 치기',
    bpm: 76,
    pickup: '5-',
    accompaniment: 'pairs',
    bars: [
      ['C--CC-E-', 'C'],
      ['D--CD-E-', 'G', 'C'],
      ['C--CE-G-', 'C'],
      ['A--A', 'F'],
      ['G--EE-C-', 'C'],
      ['D--CD-E-', 'G', 'C'],
      ['C--66-5-', 'Dm', 'G7/F'],
      ['C--A', 'C', 'F'],
      ['G--EE-C-', 'C'],
      ['D--CD-A-', 'G', 'F'],
      ['G--EE-G-', 'C'],
      ['A--c', 'F'],
      ['G--EE-C-', 'C'],
      ['D--CD-E-', 'G', 'C'],
      ['C--66-5-', 'Dm', 'G7/F'],
      ['C---', 'C'],
    ],
  },
  {
    name: '바흐 전주곡 C장조',
    focus: '두 손으로 여덟 음의 펼침화음 이어 치기',
    bpm: 98,
    accompaniment: 'solo',
    bars: [
      ['CEGceGce', 'C'],
      ['CEGceGce', 'C'],
      ['CDAdfAdf', 'Dm'],
      ['CDAdfAdf', 'Dm'],
      ['7DGdfGdf', 'G'],
      ['7DGdfGdf', 'G'],
      ['CEGceGce', 'C'],
      ['CEGceGce', 'C'],
      ['c---', 'C'],
    ],
  },
]

const stages = [
  { name: '기초', songs: basics },
  { name: '양손 연주', songs: hands },
  { name: '검은건반', songs: accidentals },
  { name: '왼손 반주', songs: accompaniment },
]
export const practiceStages = stages.map(({ name }) => name)
export const practiceSongs = stages.flatMap(({ songs }, stage) =>
  songs.map((song) => ({ ...song, stage, twoHands: song.twoHands ?? stage > 0 })),
)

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
  function phrase(melody: string, start: number, step: number, arpeggio = false) {
    for (let i = 0; i < melody.length;) {
      const onset = i++
      while (melody[i] === '-') i++
      if (melody[onset] === '.') continue
      // Let the two left-hand notes ring under the six upper notes of the prelude.
      const length = arpeggio && onset < 2 ? melody.length - onset : i - onset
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
    phrase(melody, start, beats / melody.length, style === 'solo' && !last)
    if (style === 'solo') {
      if (last) {
        for (const midi of [60, 64, 67]) add('piano', midi, start, 3.9, 0.56)
      }
      return
    }
    const changes = beats === 3 ? [first] : [first, second]
    for (const [half, chord] of changes.entries()) {
      const at = start + half * 2
      const [low, middle, high] = chords[chord]
      const third = chord === 'G7/F' ? middle : low + (chord.endsWith('m') ? 3 : 4)
      if (style && last) {
        if (half === 0) {
          add('piano', low, at, beats - 0.1, 0.56)
          add('piano', third, at, beats - 0.1, 0.45)
        }
        continue
      }
      if (style === 'alternate' || style === 'waltz') {
        add('piano', low, at, 0.92, 0.57)
        // The melody supplies G♯. Use an open fifth below it to keep both hands on one grid.
        const inner = chord === 'E' ? low : third
        for (const beat of [1, 2]) {
          add('piano', style === 'alternate' && beat === 2 ? low : inner, at + beat, 0.82, 0.43)
          if (style === 'waltz') add('piano', low + 7, at + beat, 0.82, 0.4)
        }
        continue
      }
      if (style === 'pairs') {
        add('piano', low, at, 1.85, 0.52)
        add('piano', third, at, 1.85, 0.45)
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
