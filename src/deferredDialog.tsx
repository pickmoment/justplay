import { useLayoutEffect, useRef, useState, type ComponentType } from 'react'

// Keep keyboard and MIDI input out of the instrument while a dialog downloads.
// A failed request can be retried without reloading an unsaved recording.
export function deferredDialog<P extends object>(load: () => Promise<ComponentType<P>>) {
  let cached: ComponentType<P> | undefined
  return function DeferredDialog(props: P & { close?: () => void }) {
    const [Panel, setPanel] = useState(() => cached)
    const [failed, setFailed] = useState(false)
    const dialog = useRef<HTMLDialogElement>(null)
    useLayoutEffect(() => {
      if (Panel) return
      const el = dialog.current!
      el.showModal()
      let cancelled = false
      if (!failed)
        void load().then(
          (component) => {
            cached = component
            if (!cancelled) setPanel(() => component)
          },
          () => {
            if (!cancelled) setFailed(true)
          },
        )
      return () => {
        cancelled = true
        el.close()
      }
    }, [Panel, failed])

    if (Panel) return <Panel {...props} />
    return (
      <dialog ref={dialog} onCancel={(event) => (props.close ? props.close() : event.preventDefault())}>
        <div className="sheet">
          <p role="status">{failed ? '화면을 불러오지 못했습니다.' : '불러오는 중…'}</p>
          {failed && <button onClick={() => setFailed(false)}>다시 시도</button>}
          {props.close && <button onClick={props.close}>닫기</button>}
        </div>
      </dialog>
    )
  }
}
