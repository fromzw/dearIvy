import { useEffect, useRef } from 'react'
import { meRequest } from '../data/authApi'

// Another device during focus (FR19): every tab or app window that has DearIvy open on screen tells the
// server, and the one running a focus interval asks every few seconds whether another one has since the
// interval began (functions/lib/presence.ts). Only for a logged-in student: a guest has no account to compare.

const KEY = 'dearivy.device'
const POLL_MS = 8000
const ANNOUNCE_GAP_MS = 5000

/** This tab's own id, kept for the tab only, so a second tab counts as another device too. */
export function deviceId(): string {
  try {
    const old = sessionStorage.getItem(KEY)
    if (old && /^[0-9a-f]{32}$/.test(old)) return old
  } catch { /* storage blocked */ }
  const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')
  try { sessionStorage.setItem(KEY, id) } catch { /* kept for this page only */ }
  return id
}

/**
 * Says that DearIvy is open here whenever this page opens, logs in or comes back on screen, and, while
 * `watch` is true, calls `onElsewhere` once if DearIvy is opened on another device of the same account.
 */
export function usePresence(userId: string | null, watch: boolean, onElsewhere: () => void) {
  const device = useRef('')
  if (!device.current) device.current = deviceId()
  const cb = useRef(onElsewhere)
  cb.current = onElsewhere

  useEffect(() => {
    if (!userId) return
    let last = 0
    const announce = () => {
      if (document.visibilityState !== 'visible' || Date.now() - last < ANNOUNCE_GAP_MS) return
      last = Date.now()
      void meRequest('/presence', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ device: device.current }) }).catch(() => {})
    }
    announce()
    document.addEventListener('visibilitychange', announce)
    window.addEventListener('focus', announce)
    return () => { document.removeEventListener('visibilitychange', announce); window.removeEventListener('focus', announce) }
  }, [userId])

  useEffect(() => {
    if (!userId || !watch) return
    const since = Date.now()
    let done = false
    const check = async () => {
      if (done) return
      try {
        const r = await meRequest(`/presence?device=${device.current}&since=${since}`)
        const out = r?.ok ? (await r.json()) as { elsewhere?: boolean } : null
        if (out?.elsewhere && !done) { done = true; cb.current() }
      } catch { /* offline: the next check tries again */ }
    }
    const id = window.setInterval(() => void check(), POLL_MS)
    return () => { done = true; window.clearInterval(id) }
  }, [userId, watch])
}
