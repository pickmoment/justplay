import { useCallback, useEffect, useRef, useState } from 'react'

// The instrument can fill the viewport even when native fullscreen is unavailable.
export function usePlayScreen() {
  const [active, setActive] = useState(false)
  const requested = useRef(false)

  const exit = useCallback(() => {
    requested.current = false
    setActive(false)
    if (document.fullscreenElement === document.documentElement) void document.exitFullscreen().catch(() => {})
  }, [])

  function enter() {
    requested.current = true
    setActive(true)
    if (document.fullscreenEnabled)
      void document.documentElement
        .requestFullscreen({ navigationUI: 'hide' })
        .then(() => {
          // The user can close the in-app view before the browser completes entry.
          if (!requested.current) exit()
        })
        .catch(() => {})
  }

  useEffect(() => {
    function changed() {
      if (!document.fullscreenElement) exit()
    }
    document.addEventListener('fullscreenchange', changed)
    return () => document.removeEventListener('fullscreenchange', changed)
  }, [exit])

  return { active, enter, exit }
}
