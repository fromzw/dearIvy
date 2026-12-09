import { useEffect, useRef } from 'react'

/**
 * Focus guard (Section 4.8.7): during a running focus interval, leaving the page
 * (tab switch, minimise, app switch, screen lock) resets the interval.
 * Uses the Page Visibility API plus window blur and document.hasFocus(), with a short grace period so a
 * quick click on browser chrome does not count, and a click into an embedded player isn't leaving.
 */
export function useFocusGuard(active: boolean, onLeave: (secondsAway: number) => void, graceMs = 2000) {
  const cb = useRef(onLeave)
  cb.current = onLeave

  useEffect(() => {
    if (!active) return
    let leftAt: number | null = null
    let timer: number | undefined

    // A click into an embedded player (the Spotify card) blurs the window too, but the page still has focus.
    const inPage = () => !document.hidden && document.hasFocus()
    const leave = () => {
      if (leftAt !== null || inPage()) return
      leftAt = Date.now()
      timer = window.setTimeout(() => {
        if (leftAt === null) return
        if (inPage()) { leftAt = null; return }
        cb.current((Date.now() - leftAt) / 1000)
      }, graceMs)
    }
    // Leaving the browser from inside the player sends no blur to this page, so focus is also checked every second.
    const poll = window.setInterval(() => { if (!inPage()) leave() }, 1000)
    const back = () => {
      if (leftAt === null) return
      window.clearTimeout(timer)
      leftAt = null
    }
    const onVisibility = () => (document.hidden ? leave() : back())

    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('blur', leave)
    window.addEventListener('focus', back)
    return () => {
      window.clearTimeout(timer)
      window.clearInterval(poll)
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('blur', leave)
      window.removeEventListener('focus', back)
    }
  }, [active, graceMs])
}
