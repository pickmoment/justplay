import { useEffect, useMemo, useRef } from 'react'
import type { Studio } from './studio'
import { lowerBound } from './noteSchedule'
import { position, type Track } from './types'
import { labels, nameOf } from './project'
import { X } from 'lucide-react'

import { drumNames as pads } from './drums'
const tones = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B']
function chord(notes: number[]) {
  const set = new Set(notes.map((n) => n % 12))
  for (const root of [...notes].sort((a, b) => a - b)) {
    const has = (n: number) => set.has((root + n) % 12)
    if (has(7) && (has(4) || has(3)))
      return tones[root % 12] + (has(3) ? 'm' : '') + (has(11) ? 'maj7' : has(10) ? '7' : '')
  }
  return ''
}
export function Practice({ track, studio }: { track: Track; studio: Studio }) {
  const { project: p, playing } = studio.snapshot()
  const pausedBeat = playing ? null : studio.beat
  const cues = useMemo(() => {
    const groups: { start: number; keys: number[] }[] = []
    const notes = p.notes
      .filter((n) => n.track === track)
      .map((n) => ({ start: position(n, p), midi: n.midi }))
      .sort((a, b) => a.start - b.start)
    for (const { start, midi } of notes) {
      let group = groups.at(-1)
      if (!group || start - group.start > (track === 'guitar' ? 0.2 : 0.075))
        groups.push((group = { start, keys: [] }))
      group.keys.push(midi)
    }
    return groups.map((g) => ({
      start: g.start,
      label:
        (track === 'guitar' && chord(g.keys)) ||
        g.keys.map((n) => (track === 'drums' && pads[n]) || nameOf(n)).join('+'),
    }))
  }, [track, p.notes, p.bars, p.quantize])
  const row = useRef<HTMLDivElement>(null),
    feedback = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!cues.length) return
    const paint = () => {
      const beat = studio.beat
      const index = lowerBound(cues, beat - 0.12)
      Array.from(row.current?.children ?? []).forEach((el, i) => {
        const text = cues[(index + i) % cues.length].label
        if (el.textContent !== text) el.textContent = text
      })
      const { total, correct, feedback: message } = studio.result
      const text = total
        ? message + ' · ' + correct + ' / ' + total
        : playing
          ? '표시된 음을 연주하세요'
          : '재생을 누르고 따라 해 보세요'
      if (feedback.current && feedback.current.textContent !== text) feedback.current.textContent = text
    }
    paint()
    if (!playing) return
    const timer = window.setInterval(paint, 30)
    return () => clearInterval(timer)
  }, [studio, cues, playing, pausedBeat])
  return (
    <div className="coach">
      <strong>{labels[track]} 따라 연주</strong>
      {cues.length ? (
        <>
          <div ref={row}>
            {[1, 2, 3, 4].map((i) => (
              <b key={i} />
            ))}
          </div>
          <span ref={feedback} />
        </>
      ) : (
        <span>비어 있는 트랙입니다. 노트가 있는 악기를 선택하세요.</span>
      )}
      <button className="icon" aria-label="따라 연주 종료" onClick={() => studio.practice(null)}>
        <X size={16} />
      </button>
    </div>
  )
}
