import { useImperativeHandle, useLayoutEffect, useRef, type ComponentProps } from 'react'
import type { TextCue } from './pianoLesson'

// Mirror the textarea so playback never moves the user's caret or opens the mobile keyboard.
export function MelodyArea({
  cue,
  value,
  ref,
  ...props
}: ComponentProps<'textarea'> & { value: string; cue?: Pick<TextCue, 'from' | 'to'> }) {
  const input = useRef<HTMLTextAreaElement>(null)
  useImperativeHandle(ref, () => input.current!, [])
  const layer = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const area = input.current!
    const mirror = layer.current
    if (!mirror) return
    const follow = () => {
      mirror.style.width = area.clientWidth + 'px'
      const mark = mirror.querySelector('mark')!
      const top = mark.offsetTop
      const bottom = top + mark.offsetHeight
      if (top < area.scrollTop || bottom > area.scrollTop + area.clientHeight)
        area.scrollTop = Math.max(0, top - area.clientHeight / 2 + mark.offsetHeight / 2)
      mirror.scrollTop = area.scrollTop
    }
    follow()
    const observer = new ResizeObserver(follow)
    observer.observe(area)
    return () => observer.disconnect()
  }, [cue])
  return (
    <div className="melody-area">
      <textarea
        {...props}
        ref={input}
        value={value}
        onScroll={(e) => {
          if (layer.current) layer.current.scrollTop = e.currentTarget.scrollTop
        }}
      />
      {cue && (
        <div className="melody-highlight" ref={layer} aria-hidden="true">
          {value.slice(0, cue.from)}
          <mark>{value.slice(cue.from, cue.to)}</mark>
          {value.slice(cue.to)}
        </div>
      )}
    </div>
  )
}
