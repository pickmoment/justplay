import { useLayoutEffect, useRef, useState } from 'react'
import type { LiveTake } from './liveTake'
import type { Studio } from './studio'
import type { Track } from './types'

export function RecordButton({
  studio,
  track,
  take,
  disabled,
}: {
  studio: Studio
  track: Track
  take?: LiveTake
  disabled: boolean
}) {
  const [pulse, setPulse] = useState(-4)
  useLayoutEffect(() => {
    if (!take) return
    let frame = 0
    let previous: number | undefined
    function paint() {
      const beat = Math.max(-4, Math.floor(take!.beat(studio.audioTime())))
      if (beat !== previous) {
        previous = beat
        setPulse(beat)
      }
      frame = requestAnimationFrame(paint)
    }
    paint()
    return () => cancelAnimationFrame(frame)
  }, [take, studio])
  const preparing = !!take && pulse < 0
  const label = !take ? '연주 녹음' : preparing ? '녹음 준비 취소' : '녹음 끝'
  return (
    <>
      <button
        className="take-button"
        disabled={disabled}
        aria-label={label}
        title={take ? label : '네 박을 센 뒤 연주 녹음'}
        aria-pressed={!!take}
        onClick={() => (take ? studio.finishTake() : studio.startTake(track))}
      >
        <i />
        <b>{!take ? '녹음' : preparing ? '취소' : Math.floor(pulse / 4) + 1 + ' · ' + ((pulse % 4) + 1)}</b>
      </button>
      {take && pulse < 1 && (
        <div className="take-guide" role="status">
          <small>
            {preparing ? '녹음 준비' : '녹음 중'} · {take.bpm} BPM
          </small>
          <strong key={pulse}>{preparing ? -pulse : '시작'}</strong>
          <div aria-hidden="true">
            {[0, 1, 2, 3].map((i) => (
              <i key={i} className={i <= pulse + 4 ? 'lit' : ''} />
            ))}
          </div>
        </div>
      )}
    </>
  )
}
