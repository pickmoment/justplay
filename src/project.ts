import { type Mixer, type Note, type Project, type Track, tracks } from './types'

export const labels = { piano: '피아노', guitar: '기타', bass: '베이스', drums: '드럼' }
export const colors = { piano: '#b39afa', guitar: '#ffb665', bass: '#5ed9cd', drums: '#fa8196' }
export const uid = () =>
  globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2)
export const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))
export function emptyProject(name = '새 프로젝트'): Project {
  const mixer = Object.fromEntries(tracks.map((t) => [t, { muted: false, solo: false, volume: 0.8 }])) as Mixer
  return { id: uid(), name, mixer, bars: 4, bpm: 96, quantize: 0, notes: [], updated: Date.now() }
}
export function demoProject() {
  const song = emptyProject('Midnight Groove')
  function add(track: Track, midi: number, start: number, duration: number, velocity: number, style?: string) {
    song.notes.push({ id: uid(), track, midi, start, duration, velocity, style })
  }
  const chords = [
    [53, 57, 60, 64],
    [52, 55, 59, 62],
    [50, 53, 57, 60],
    [48, 52, 55, 59],
  ]
  const melody = [
    [72, 76, 79, 76, 72, 69],
    [71, 74, 79, 83, 81, 79],
    [77, 76, 72, 69, 72, 76],
    [74, 72, 71, 67, 69, 71],
  ]
  for (let i = 0; i < 4; i++) {
    const offset = i * 4,
      chord = chords[i]
    const times = i % 2 === 0 ? [0, 0.75, 1.5, 2, 2.5, 3.5] : [0, 0.5, 1, 1.75, 2.5, 3]
    times.forEach((t, j) =>
      add('piano', melody[i][j], offset + t, (times[j + 1] ?? 4) - t - 0.1, j % 3 === 0 ? 0.78 : 0.61),
    )
    for (const [t, d] of [
      [0, 0.74],
      [1, 0.29],
      [1.5, 0.85],
      [2.75, 0.31],
      [3.5, 0.35],
    ]) {
      chord.forEach((m, k) => add('guitar', m, offset + t + k * 0.026, d - k * 0.026, t % 1 ? 0.46 : 0.58))
    }
    const root = chord[0] - 12
    for (const [t, p, d] of [
      [0, 0, 0.85],
      [1.25, 0, 0.19],
      [1.5, 7, 0.45],
      [2.25, chord[1] - chord[0], 0.46],
      [3, 7, 0.38],
      [3.5, 0, 0.36],
    ])
      add('bass', root + p, offset + t, d, 0.74)
    for (let j = 0; j < 8; j++)
      add('drums', i === 3 && j === 7 ? 46 : 42, offset + j * 0.5, 0.13, j % 2 ? 0.39 : 0.59)
    for (const t of i % 2 ? [0, 0.75, 2, 2.5] : [0, 1.5, 2.75]) add('drums', 36, offset + t, 0.17, 0.85)
    for (const t of [1, 3]) add('drums', 38, offset + t, 0.14, 0.75)
  }
  return song
}
export function nameOf(midi: number) {
  return (
    ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'][midi % 12] + (Math.floor(midi / 12) - 1)
  )
}
export function resizeProject(p: Project, bars: number): Project {
  return {
    ...p,
    bars,
    notes: p.notes
      .filter((n) => n.start < bars * 4)
      .map((n) => (n.duration > bars * 4 ? { ...n, duration: bars * 4 } : n)),
  }
}
export function arrange(notes: Note[], track: Track) {
  const subset = notes.filter((n) => n.track === track)
  let min = 127,
    max = 0
  for (const n of subset) {
    min = Math.min(n.midi, min)
    max = Math.max(n.midi, max)
  }
  return { subset, min, max }
}
