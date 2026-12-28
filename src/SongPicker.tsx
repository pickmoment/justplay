import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Import, X } from 'lucide-react'
import { exampleLesson, lesson, type Lesson } from './pianoLesson'
import { readPerformance } from './midi'
import { practiceSongs, practiceProject, practiceStages } from './practiceSongs'

export function SongPicker({
  current,
  choose,
  close,
}: {
  current?: string
  choose: (song: Lesson) => void
  close: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [error, fail] = useState('')
  const [stage, setStage] = useState(() => practiceSongs.find((s) => s.name === current)?.stage ?? 0)
  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [])
  return createPortal(
    <dialog
      ref={dialog}
      aria-labelledby="lesson-title"
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div className="sheet lesson-picker">
        <div className="sheet-head">
          <h2 id="lesson-title">피아노 따라 치기</h2>
          <button className="icon" aria-label="닫기" onClick={close}>
            <X size={20} />
          </button>
        </div>
        <p>표시된 건반을 누르면 다음 음으로 넘어가요. 곡을 고른 뒤 듣기로 먼저 들어 보세요.</p>
        <button className="primary full" onClick={() => input.current?.click()}>
          <Import size={16} /> 내 MIDI 파일 선택
        </button>
        <input
          ref={input}
          type="file"
          hidden
          accept=".mid,.midi"
          onChange={async (e) => {
            const file = e.currentTarget.files?.[0]
            e.currentTarget.value = ''
            if (!file) return
            try {
              const bytes = await file.arrayBuffer()
              if (dialog.current?.open)
                choose(lesson(file.name.replace(/\.midi?$/i, ''), readPerformance(bytes)))
            } catch (err) {
              fail((err as Error).message)
            }
          }}
        />
        {error && <p role="alert">{error}</p>}
        <div className="lesson-stages" role="group" aria-label="연습 단계">
          {practiceStages.map((name, index) => (
            <button key={name} aria-pressed={stage === index} onClick={() => setStage(index)}>
              <small>{index + 1}단계</small>
              {name}
            </button>
          ))}
        </div>
        {practiceSongs.map(
          (song, i) =>
            song.stage === stage && (
              <div className="item" key={song.name}>
                <button onClick={() => choose(exampleLesson(practiceProject(song)))}>
                  <b>{String(i + 1).padStart(2, '0')}</b>
                  <span>
                    {song.name}
                    <small>{song.focus}</small>
                  </span>
                  <small>{song.bpm} BPM</small>
                </button>
              </div>
            ),
        )}
      </div>
    </dialog>,
    document.body,
  )
}
