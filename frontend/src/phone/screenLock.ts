/**
 * Telling "locked the phone" apart from "switched to another app or tab". A web page sees both as the page being
 * hidden. Chrome on Android (and other Chromium browsers) has the Idle Detection API, which also reports whether the
 * screen is locked, after the student allows it once. Safari on iPhone has no such API, so there a lock still looks
 * like leaving.
 */
type Detector = EventTarget & { screenState: 'locked' | 'unlocked' | null; start: (o: { threshold: number; signal: AbortSignal }) => Promise<void> }
type DetectorClass = { new (): Detector; requestPermission: () => Promise<'granted' | 'denied'> }

const Idle = (globalThis as unknown as { IdleDetector?: DetectorClass }).IdleDetector
export const canTellLock = !!Idle

let detector: Detector | null = null
let lockedAt = 0
let started: Promise<boolean> | null = null
const listeners = new Set<() => void>()

/** True if the screen is locked now, or was locked around or after `since`. */
export function lockedSince(since: number) {
  return detector?.screenState === 'locked' || lockedAt >= since - 1500
}

/** Calls fn whenever the screen locks. */
export function onLock(fn: () => void) {
  listeners.add(fn)
  return () => { listeners.delete(fn) }
}

async function begin() {
  if (!Idle) return false
  try {
    const d = new Idle()
    d.addEventListener('change', () => {
      if (d.screenState === 'locked') { lockedAt = Date.now(); listeners.forEach((f) => f()) }
    })
    await d.start({ threshold: 60_000, signal: new AbortController().signal })
    detector = d
    return true
  } catch { return false }
}

/** Starts watching for screen locks if the student already allowed it. */
export async function startIfAllowed() {
  if (!Idle) return false
  try {
    const p = await navigator.permissions.query({ name: 'idle-detection' as PermissionName })
    if (p.state !== 'granted') return false
  } catch { return false }
  started ??= begin()
  return started
}

/** Asks to watch for screen locks. Needs a tap. */
export async function allowLockDetection() {
  if (!Idle) return false
  try { if ((await Idle.requestPermission()) !== 'granted') return false } catch { return false }
  started ??= begin()
  return started
}
