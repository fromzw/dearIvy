import { useCallback, useEffect, useRef, useState } from 'react'

type Sentinel = { released: boolean; release: () => Promise<void>; addEventListener: (t: 'release', f: () => void) => void }
type WakeLockApi = { request: (t: 'screen') => Promise<Sentinel> }

/**
 * Keeps the phone's screen on while the timer is open, so the phone never locks itself (an automatic lock hides the
 * page exactly like switching apps, and would reset focus). The browser drops a wake lock whenever the page is hidden
 * and sometimes on its own, so it is taken again each time the page comes back, and on any tap. Browsers without the
 * Wake Lock API get the older trick: a tiny silent video playing in a loop, which also stops the screen dimming.
 */
export type AwakeMode = 'lock' | 'video' | 'off'

export function useKeepAwake() {
  // 'lock' is the real Wake Lock. 'video' is the fallback, which not every phone honours. Opening the page from the
  // camera gives it no tap, and some browsers only grant a wake lock after one, so the page asks for a tap.
  const [mode, setMode] = useState<AwakeMode>('off')
  const lock = useRef<Sentinel | null>(null)
  const video = useRef<HTMLVideoElement | null>(null)

  const acquire = useCallback(async () => {
    if (document.hidden) return
    if (lock.current && !lock.current.released) return
    const wl = (navigator as unknown as { wakeLock?: WakeLockApi }).wakeLock
    if (wl) {
      try {
        const s = await wl.request('screen')
        lock.current = s
        setMode('lock')
        s.addEventListener('release', () => {
          setMode('off')
          if (!document.hidden) void acquire() // dropped while still on screen (battery saver and the like): take it again
        })
        return
      } catch { /* not allowed right now: fall through to the video */ }
    }
    if (!video.current) {
      const v = document.createElement('video')
      v.src = 'keep-awake.mp4'
      v.muted = true
      v.loop = true
      v.playsInline = true
      v.setAttribute('playsinline', '')
      v.setAttribute('aria-hidden', 'true')
      v.style.cssText = 'position:fixed;width:1px;height:1px;opacity:0.01;pointer-events:none;bottom:0;left:0'
      document.body.appendChild(v)
      video.current = v
    }
    try { await video.current.play(); setMode((m) => (m === 'lock' ? m : 'video')) } catch { setMode((m) => (m === 'lock' ? m : 'off')) }
  }, [])

  useEffect(() => {
    void acquire()
    const onVisible = () => { if (!document.hidden) void acquire() }
    const onTap = () => void acquire()
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('pageshow', onVisible)
    window.addEventListener('pointerdown', onTap)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('pageshow', onVisible)
      window.removeEventListener('pointerdown', onTap)
      void lock.current?.release().catch(() => {})
      lock.current = null
      video.current?.pause()
      video.current?.remove()
      video.current = null
    }
  }, [acquire])

  return { mode, awake: mode === 'lock', keepAwake: acquire }
}
