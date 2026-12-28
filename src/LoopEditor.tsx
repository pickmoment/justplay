import { useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft, ChevronRight, Headphones, Play, Square, Trash2, Undo2, X } from 'lucide-react'
import { drumNames } from './drums'
import { uid } from './project'
import { changeHit, loopGridKey, shiftHit, stepCells, stepOf, type LoopHit } from './loopPattern'
import type { DrumLoop, LoopPattern } from './drumLoop'
import type { Note } from './types'

const name = (midi: number) => drumNames[midi] ?? '드럼 ' + midi
const beatLabels = ['1', 'e', '&', 'a', '2', 'e', '&', 'a', '3', 'e', '&', 'a', '4', 'e', '&', 'a']

export function LoopEditor({ loop, close }: { loop: DrumLoop; close: () => void }) {
  const { running, bars, layers, snap } = useSyncExternalStore(loop.subscribe, loop.snapshot)
  const [pattern, setPattern] = useState<LoopPattern>({ layers, snap })
  const [layer, setLayer] = useState(-1)
  const [solo, setSolo] = useState(false)
  const [cursor, setCursor] = useState(() => ({ bar: Math.floor(loop.beat / 4), row: 0, step: 0 }))
  const { bar, row, step } = cursor
  const cell = useRef<HTMLButtonElement>(null)
  const focusRequested = useRef(false)
  const [rows, setRows] = useState(() => [
    ...new Set([36, 38, 42, ...layers.flatMap((l) => l.notes.map((n) => n.midi))]),
  ])
  const [selected, select] = useState<string>()
  const history = useRef<LoopPattern[]>([])
  const sliding = useRef(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const head = useRef<HTMLDivElement>(null)
  const pages = useRef<HTMLDivElement>(null)
  const cells = useMemo(() => stepCells(pattern, bars, bar, layer), [pattern, bars, bar, layer])
  const group = cells.get(rows[row])?.[step] ?? []
  const hit = group.find((h) => h.note.id === selected) ?? group[0]
  const target = layer === -1 ? pattern.layers.length - 1 : layer
  const count = pattern.layers.reduce((n, l) => n + l.notes.length, 0)
  const msPerBeat = 60000 / loop.tempo
  const offset = hit ? hit.note.start - Math.round(hit.note.start * 4) / 4 : 0
  const limit = Math.ceil(msPerBeat / 8) - 1

  useLayoutEffect(() => {
    const el = dialog.current!
    el.showModal()
    cell.current?.focus()
    return () => {
      loop.finishEdit()
      el.close()
    }
  }, [loop])
  useLayoutEffect(() => {
    if (!focusRequested.current) return
    focusRequested.current = false
    cell.current?.focus({ preventScroll: true })
    cell.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [cursor])
  useLayoutEffect(() => {
    loop.previewEdit(solo && layer >= 0 ? { ...pattern, layers: [pattern.layers[layer]] } : pattern)
  }, [loop, pattern, layer, solo])
  useLayoutEffect(() => {
    if (!running) return
    let frame = 0
    let lastPage = -1
    function paint() {
      const current = loop.beat / 4
      const page = Math.floor(current)
      if (head.current) {
        head.current.hidden = page !== bar
        head.current.style.left = (current - page) * 100 + '%'
      }
      if (page !== lastPage) {
        lastPage = page
        for (const button of pages.current?.children ?? [])
          button.classList.toggle('playing', Number(button.getAttribute('data-bar')) === page)
      }
      frame = requestAnimationFrame(paint)
    }
    paint()
    return () => {
      cancelAnimationFrame(frame)
      for (const button of pages.current?.children ?? []) button.classList.remove('playing')
    }
  }, [loop, bar, running])

  function edit(next: LoopPattern, range = false) {
    if (!range || !sliding.current) {
      history.current.push(pattern)
      if (history.current.length > 80) history.current.shift()
    }
    sliding.current = range
    setPattern(next)
  }
  function undo() {
    const previous = history.current.pop()
    if (!previous) return
    sliding.current = false
    setPattern(previous)
    select(undefined)
  }
  function update(note: Note, range = false) {
    if (!hit) return
    edit(changeHit(pattern, { layer: hit.layer, note }), range)
    const next = stepOf(note, bars, pattern.snap)
    setCursor({ bar: Math.floor(next / 16), row, step: next % 16 })
    select(note.id)
  }
  function choose(midi: number, step: number, hits: LoopHit[], previous = selected) {
    sliding.current = false
    let note: Note
    if (hits.length) {
      const index = hits.findIndex((h) => h.note.id === previous)
      note = hits[(index + 1) % hits.length].note
    } else {
      note = { id: uid(), track: 'drums', midi, start: bar * 4 + step / 4, duration: 0.15, velocity: 0.74 }
      edit(changeHit(pattern, { note, layer: target }))
    }
    select(note.id)
    loop.audition(note)
  }
  function removeHit() {
    if (!hit) return
    edit(changeHit(pattern, hit, true))
    select(undefined)
    cell.current?.focus()
  }
  function gridKey(e: React.KeyboardEvent<HTMLButtonElement>) {
    if (e.altKey || e.metaKey || e.ctrlKey || e.nativeEvent.isComposing) return
    const action = loopGridKey(e.key, cursor, bars, rows.length)
    if (!action) return
    e.preventDefault()
    if (typeof action === 'object') {
      if (action.bar === bar && action.row === row && action.step === step) return
      focusRequested.current = true
      setCursor(action)
      select(undefined)
    } else if (!e.repeat) {
      if (action === 'delete') removeHit()
      else choose(rows[row], step, group, hit?.note.id)
    }
  }
  const endSlide = () => {
    sliding.current = false
  }
  return createPortal(
    <dialog
      className="loop-editor"
      ref={dialog}
      role="dialog"
      aria-labelledby="beat-title"
      onCancel={close}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.repeat) return
        if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') {
          e.preventDefault()
          undo()
        } else if (e.code === 'KeyP' && !e.ctrlKey && !e.metaKey && (running || count)) {
          e.preventDefault()
          loop.togglePlay()
        }
      }}
    >
      <div className="beat-title">
        <h2 id="beat-title">루프 편집</h2>
        <span>
          {bars}마디 · {loop.tempo} BPM
        </span>
        <button className="icon" aria-label="편집 취소하고 닫기" onClick={close}>
          <X size={19} />
        </button>
      </div>
      <div className="beat-tools">
        <button
          className="beat-play"
          disabled={!count && !running}
          onClick={loop.togglePlay}
          title="재생 · 정지 (P)"
        >
          {running ? <Square size={13} fill="currentColor" /> : <Play size={14} fill="currentColor" />}
          {running ? '정지' : '재생'}
        </button>
        <select
          aria-label="편집할 겹"
          value={layer}
          onChange={(e) => {
            setLayer(+e.target.value)
            if (+e.target.value === -1) setSolo(false)
            select(undefined)
          }}
        >
          <option value={-1}>전체 겹</option>
          {pattern.layers.map((l, i) => (
            <option key={i} value={i}>
              {i + 1}겹 · {l.notes.length}타
            </option>
          ))}
        </select>
        <button
          disabled={layer < 0}
          aria-pressed={solo}
          onClick={() => setSolo(!solo)}
          title="선택한 겹만 듣기"
        >
          <Headphones size={15} />이 겹만
        </button>
        <button aria-pressed={pattern.snap} onClick={() => edit({ ...pattern, snap: !pattern.snap })}>
          박자 보정 {pattern.snap ? '켬' : '끔'}
        </button>
      </div>
      <div className="beat-pages" ref={pages}>
        {Array.from({ length: bars }, (_, i) => (
          <button
            key={i}
            data-bar={i}
            aria-pressed={i === bar}
            onClick={() => {
              setCursor({ ...cursor, bar: i })
              select(undefined)
              focusRequested.current = true
            }}
          >
            {i + 1}마디
          </button>
        ))}
        {rows.length < Object.keys(drumNames).length && (
          <select
            aria-label="소리 추가"
            value=""
            onChange={(e) => {
              setRows([...rows, +e.target.value])
              setCursor({ ...cursor, row: rows.length })
              select(undefined)
              focusRequested.current = true
            }}
          >
            <option value="" disabled>
              ＋ 소리 추가
            </option>
            {Object.entries(drumNames)
              .filter(([m]) => !rows.includes(+m))
              .map(([m, label]) => (
                <option key={m} value={m}>
                  {label}
                </option>
              ))}
          </select>
        )}
      </div>
      <div className="beat-scroll">
        <div className="beat-grid">
          <div className="beat-line beat-numbers" aria-hidden="true">
            <span>16분음표</span>
            {beatLabels.map((label, i) => (
              <span key={i}>{label}</span>
            ))}
          </div>
          {rows.map((midi, r) => (
            <div key={midi} className="beat-line" data-sound={midi} role="group" aria-label={name(midi)}>
              <span>{name(midi)}</span>
              {beatLabels.map((_, i) => {
                const hits = cells.get(midi)?.[i] ?? []
                const level = Math.max(0, ...hits.map((h) => h.note.velocity))
                const current = r === row && i === step
                const label = name(midi) + ' ' + (bar + 1) + '마디 ' + (i + 1) + '칸'
                return (
                  <button
                    key={i}
                    aria-label={label + (hits.length ? ' · ' + hits.length + '타' : ' 추가')}
                    aria-pressed={current && !!hit}
                    ref={current ? cell : undefined}
                    tabIndex={current ? 0 : -1}
                    onFocus={() => {
                      if (!current) {
                        setCursor({ bar, row: r, step: i })
                        select(undefined)
                      }
                    }}
                    onKeyDown={gridKey}
                    onClick={(e) => {
                      e.currentTarget.focus()
                      choose(midi, i, hits)
                    }}
                  >
                    {!!hits.length && <i style={{ height: 25 + level * 75 + '%' }} />}
                    {hits.length > 1 && <b>{hits.length}</b>}
                  </button>
                )
              })}
            </div>
          ))}
          {running && (
            <div className="beat-head" aria-hidden="true">
              <div ref={head} />
            </div>
          )}
        </div>
      </div>
      <div className="beat-keys" aria-label="루프 편집 단축키">
        <span>
          <kbd>← ↑ ↓ →</kbd> 이동
        </span>
        <span>
          <kbd>Enter</kbd> / <kbd>Space</kbd> 입력·선택
        </span>
        <span>
          <kbd>Del</kbd> / <kbd>⌫</kbd> 삭제
        </span>
      </div>
      <div
        className="beat-inspector"
        onPointerUp={endSlide}
        onPointerCancel={endSlide}
        onKeyUp={endSlide}
        onBlur={endSlide}
      >
        {hit ? (
          <>
            <div className="beat-hit">
              <strong>{name(hit.note.midi)}</strong>
              <span>
                {hit.layer + 1}겹 · {(stepOf(hit.note, bars, pattern.snap) % 16) + 1}칸
              </span>
              {group.length > 1 && (
                <button onClick={() => choose(hit.note.midi, step, group, hit.note.id)}>
                  {group.indexOf(hit) + 1}/{group.length}타 · 다음
                </button>
              )}
              <button aria-label="한 칸 앞당기기" onClick={() => update(shiftHit(hit.note, -0.25, bars))}>
                <ChevronLeft size={17} />
              </button>
              <button aria-label="한 칸 뒤로 옮기기" onClick={() => update(shiftHit(hit.note, 0.25, bars))}>
                <ChevronRight size={17} />
              </button>
              <button className="beat-delete" onClick={removeHit}>
                <Trash2 size={15} />
                삭제
              </button>
            </div>
            <div className="beat-levels">
              <label>
                강약
                <input
                  type="range"
                  min="1"
                  max="100"
                  value={Math.round(hit.note.velocity * 100)}
                  onChange={(e) => update({ ...hit.note, velocity: +e.target.value / 100 }, true)}
                  onPointerUp={() => loop.audition(hit.note)}
                />
                <output>{Math.round(hit.note.velocity * 100)}%</output>
              </label>
              {pattern.snap ? (
                <span>박자 보정을 끄면 타이밍을 조절할 수 있어요.</span>
              ) : (
                <label>
                  타이밍
                  <input
                    type="range"
                    min={-limit}
                    max={limit}
                    value={Math.round(offset * msPerBeat)}
                    onChange={(e) =>
                      update(shiftHit(hit.note, +e.target.value / msPerBeat - offset, bars), true)
                    }
                  />
                  <output>{Math.round(offset * msPerBeat)} ms</output>
                </label>
              )}
            </div>
          </>
        ) : (
          <p>
            색이 있는 칸을 눌러 위치와 강약을 조절하세요.
            <br />
            빈칸을 누르면 {target + 1}겹에 타격이 추가됩니다.
          </p>
        )}
      </div>
      <div className="beat-footer">
        <button disabled={!history.current.length} onClick={undo} title="편집 되돌리기 (Ctrl+Z)">
          <Undo2 size={16} />
          되돌리기
        </button>
        <span>{count ? count + '타' : '적용하면 루프가 비워집니다'}</span>
        <button onClick={close}>취소</button>
        <button
          className="primary"
          onClick={() => {
            loop.finishEdit(pattern)
            close()
          }}
        >
          적용
        </button>
      </div>
    </dialog>,
    document.body,
  )
}
