import { Fragment, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { ChevronLeft, ChevronRight, Minus, Plus } from 'lucide-react'
import { drumNames } from './drums'
import { clamp, nameOf } from './project'
import { tint } from './Timeline'
import { adjustTiming, nudgeTiming, type TimingAction } from './noteTiming'
import type { Note, Track } from './types'

export function pitch(track: Track, midi: number) {
  return track === 'drums' ? (drumNames[midi] ?? '드럼 ' + midi) : nameOf(midi)
}

type Props = {
  track: Track
  notes: Note[]
  selected?: Note
  from: number
  bars: number
  cursor: React.RefObject<HTMLElement | null>
  playing: boolean
  busy: boolean
  select: (id: string) => void
  add: (midi: number, start: number) => void
  commit: (note: Note) => void
}
type Drag = {
  pointer: number
  x: number
  width: number
  action: TimingAction
  original: Note
}

export function TakeRoll({
  track,
  notes,
  selected,
  from,
  bars,
  cursor,
  playing,
  busy,
  select,
  add,
  commit,
}: Props) {
  const score = useRef<HTMLDivElement>(null)
  const gesture = useRef<Drag | null>(null)
  const [preview, setPreview] = useState<Note>()
  const [grid, setGrid] = useState(0.25)
  const rows = useMemo(() => {
    const byPitch = new Map<number, Note[]>()
    for (const note of notes) {
      const row = byPitch.get(note.midi)
      if (row) row.push(note)
      else byPitch.set(note.midi, [note])
    }
    return [...byPitch].sort(([a], [b]) => b - a)
  }, [notes])

  function begin(e: PointerEvent<HTMLButtonElement>, original: Note, action: TimingAction) {
    if (e.button !== 0 || !e.isPrimary || gesture.current || playing || busy) return
    const width = e.currentTarget.parentElement!.getBoundingClientRect().width
    if (!width) return
    select(original.id)
    // Capture on the score: a handle can leave the current bar during the gesture.
    score.current!.setPointerCapture(e.pointerId)
    gesture.current = { pointer: e.pointerId, x: e.clientX, width, action, original }
  }
  function dragged(e: PointerEvent<HTMLDivElement>) {
    const g = gesture.current
    if (!g || g.pointer !== e.pointerId) return
    const dx = e.clientX - g.x
    if (Math.abs(dx) < 3) return
    return adjustTiming(g.original, g.action, (dx * 4) / g.width, bars, e.shiftKey ? 0 : grid)
  }
  function clear() {
    gesture.current = null
    setPreview(undefined)
  }
  function nudge(note: Note | undefined, action: TimingAction, direction: number) {
    if (!note || gesture.current) return
    commit(nudgeTiming(note, action, direction, bars, grid))
  }
  function controls(n: Note, action: TimingAction) {
    return {
      onPointerDown: (e: PointerEvent<HTMLButtonElement>) => begin(e, n, action),
      onClick: (e: React.MouseEvent) => {
        e.stopPropagation()
        select(n.id)
      },
      onKeyDown: (e: React.KeyboardEvent) => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
        e.preventDefault()
        nudge(n, e.shiftKey ? 'end' : action, e.key === 'ArrowLeft' ? -1 : 1)
      },
    }
  }
  return (
    <>
      <div className="take-timing" inert={playing || busy}>
        <label>
          간격
          <select aria-label="편집 간격" value={grid} onChange={(e) => setGrid(+e.target.value)}>
            <option value={0.5}>8분음표</option>
            <option value={0.25}>16분음표</option>
            <option value={0.125}>32분음표</option>
            <option value={0}>자유</option>
          </select>
        </label>
        <div>
          위치
          <button
            aria-label="음 앞당기기"
            disabled={!selected || selected.start <= 0}
            onClick={() => nudge(selected, 'move', -1)}
          >
            <ChevronLeft size={16} />
          </button>
          <button
            aria-label="음 뒤로 옮기기"
            disabled={!selected || selected.start + selected.duration >= bars * 4}
            onClick={() => nudge(selected, 'move', 1)}
          >
            <ChevronRight size={16} />
          </button>
        </div>
        <div>
          길이
          <button
            aria-label="음 줄이기"
            disabled={!selected || selected.duration <= (grid || 0.01)}
            onClick={() => nudge(selected, 'end', -1)}
          >
            <Minus size={15} />
          </button>
          <button
            aria-label="음 늘리기"
            disabled={!selected || selected.start + selected.duration >= bars * 4}
            onClick={() => nudge(selected, 'end', 1)}
          >
            <Plus size={15} />
          </button>
        </div>
      </div>
      <div className="take-scroll" style={tint(track)} inert={playing || busy}>
        <div
          className="take-score"
          ref={score}
          onPointerMove={(e) => {
            if (gesture.current?.pointer === e.pointerId) setPreview(dragged(e))
          }}
          onPointerUp={(e) => {
            if (gesture.current?.pointer !== e.pointerId) return
            const result = dragged(e)
            clear()
            if (result) commit(result)
          }}
          onLostPointerCapture={(e) => {
            if (gesture.current?.pointer === e.pointerId) clear()
          }}
          onPointerCancel={(e) => {
            if (gesture.current?.pointer === e.pointerId) clear()
          }}
          style={{ '--step': (grid || 0.25) * 25 + '%' } as CSSProperties}
        >
          <div className="take-row take-ruler">
            <b>박자</b>
            <div>
              {[1, 2, 3, 4].map((i) => (
                <span key={i}>{i}</span>
              ))}
            </div>
          </div>
          {rows.map(([midi, row]) => (
            <div key={midi} className="take-row">
              <b>{pitch(track, midi)}</b>
              <div
                className="take-lane"
                onClick={(e) => {
                  if (e.target !== e.currentTarget) return
                  const r = e.currentTarget.getBoundingClientRect()
                  const beat = clamp(((e.clientX - r.left) / r.width) * 4, 0, 3.999)
                  add(midi, from + (grid ? Math.floor(beat / grid) * grid : beat))
                }}
              >
                {row.map((original) => {
                  const active = original.id === selected?.id
                  const n = active && preview ? preview : original
                  const left = Math.max(n.start, from)
                  const end = n.start + n.duration
                  const width = Math.min(from + 4, end) - left
                  if (width <= 0) return null
                  const x = (left - from) * 25 + '%'
                  const label = pitch(track, midi) + ' ' + ((n.start % 4) + 1).toFixed(2) + '박'
                  return (
                    <Fragment key={n.id}>
                      <button
                        className="take-block"
                        aria-pressed={active}
                        aria-label={label}
                        title={label + ' · 좌우로 끌어 이동'}
                        style={{
                          left: 'min(' + x + ', calc(100% - 6px))',
                          width: width * 25 + '%',
                          opacity: active ? 1 : 0.45 + n.velocity * 0.54,
                        }}
                        {...controls(n, 'move')}
                      />
                      {active && !playing && (
                        <>
                          {n.start >= from && (
                            <button
                              className="take-grip left"
                              aria-label="시작점 조절"
                              title="시작점 조절"
                              style={{ '--edge': x } as CSSProperties}
                              {...controls(n, 'start')}
                            >
                              <ChevronLeft size={15} />
                            </button>
                          )}
                          {end <= from + 4 && (
                            <button
                              className="take-grip right"
                              aria-label="끝점 조절"
                              title="끝점 조절"
                              style={{ '--edge': (end - from) * 25 + '%' } as CSSProperties}
                              {...controls(n, 'end')}
                            >
                              <ChevronRight size={15} />
                            </button>
                          )}
                        </>
                      )}
                    </Fragment>
                  )
                })}
              </div>
            </div>
          ))}
          {!rows.length && <p>이 마디에 연주한 음이 없습니다.</p>}
          {playing && (
            <div className="take-cursor">
              <i ref={cursor} />
            </div>
          )}
        </div>
      </div>
      <div className="take-hint">
        {preview ? (
          <strong>
            {Math.floor(preview.start / 4) + 1}마디 · {+((preview.start % 4) + 1).toFixed(3)}박 시작 · 길이{' '}
            {+preview.duration.toFixed(3)}박
          </strong>
        ) : (
          '막대를 끌어 이동하고 양 끝의 손잡이로 길이를 조절하세요.'
        )}
      </div>
    </>
  )
}
