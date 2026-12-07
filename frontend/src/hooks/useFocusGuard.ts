import { useEffect, useRef } from 'react'

/**
 * Focus guard (Section 4.8.7): during a running focus interval, leaving the page
 * (tab switch, minimise, app switch, screen lock) resets the interval.
 * Uses the Page Visibility API plus window blur, with a short grace period so a
 * quick click on browser chrome does not count.
 */
export function useFocusGuard(active: boolean, onLeave: (secondsAway: number) => void, graceMs = 2000) {
  const cb = useRef(onLeave)
  cb.current = onLeave

  useEffect(() => {
    if (!active) return
    let leftAt: number | null = null
    let timer: number | undefined

    const leave = () => {
      if (leftAt !== null) return
      leftAt = Date.now()
      timer = window.setTimeout(() => {
        if (leftAt !== null) cb.current((Date.now() - leftAt) / 1000)
      }, graceMs)
    }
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
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('blur', leave)
      window.removeEventListener('focus', back)
    }
  }, [active, graceMs])
}
