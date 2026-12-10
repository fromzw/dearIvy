import { useCallback, useEffect, useRef, useState } from 'react'

export type Phase = 'focus' | 'short' | 'long'

export interface PomodoroSettings {
  focusMin: number
  shortMin: number
  longMin: number
  longEvery: number // a long break after this many focus intervals
}

export const defaultSettings: PomodoroSettings = { focusMin: 25, shortMin: 5, longMin: 15, longEvery: 4 }

/**
 * The visible timer only (the report keeps the authoritative session log on the server).
 * Remaining time is computed from a deadline, so a throttled background tab does not drift.
 */
export function usePomodoro(settings: PomodoroSettings = defaultSettings, onPhaseEnd?: (p: Phase, next: Phase) => void) {
  const [phase, setPhase] = useState<Phase>('focus')
  const [running, setRunning] = useState(false)
  const [completed, setCompleted] = useState(0)
  const length = (p: Phase) => (p === 'focus' ? settings.focusMin : p === 'short' ? settings.shortMin : settings.longMin) * 60
  const [remaining, setRemaining] = useState(length('focus'))
  const deadline = useRef<number | null>(null)
  const [endsAt, setEndsAt] = useState<number | null>(null) // when the running interval ends, for the paired phone
  const finishRef = useRef(() => {})
  finishRef.current = () => {
    let next: Phase = 'focus'
    if (phase === 'focus') {
      const done = completed + 1
      setCompleted(done)
      next = done % settings.longEvery === 0 ? 'long' : 'short'
    }
    onPhaseEnd?.(phase, next)
    setPhase(next)
    setRemaining(length(next))
  }

  useEffect(() => {
    if (!running) return
    deadline.current = Date.now() + remaining * 1000
    setEndsAt(deadline.current)
    const id = window.setInterval(() => {
      const left = Math.max(0, Math.round((deadline.current! - Date.now()) / 1000))
      setRemaining(left)
      if (left === 0) {
        window.clearInterval(id)
        setRunning(false)
        finishRef.current()
      }
    }, 250)
    return () => { window.clearInterval(id); setEndsAt(null) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running])

  const start = useCallback(() => setRunning(true), [])
  const pause = useCallback(() => setRunning(false), [])
  /** Reset the current interval to its full length (also used by the focus guard). */
  const reset = useCallback(() => {
    setRunning(false)
    setRemaining(length(phase))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, settings])

  const total = length(phase)
  return { phase, running, remaining, total, endsAt, progress: 1 - remaining / total, completed, start, pause, reset }
}
