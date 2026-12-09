import { useEffect, useState } from 'react'
import { notify } from '../lib/alerts.ts'

// Automatic review reminders (E3, FR12): once a day, at the time the student picks, DearIvy reminds them
// when study cards are due. While DearIvy is open it shows a notice (and a system notification if the page
// isn't on screen). When DearIvy is installed as an app and the browser allows background checks
// (Periodic Background Sync, in Chrome and Edge), the service worker (public/sw.js) reminds them with
// DearIvy closed too, from the due dates this hook leaves for it.

const LAST = 'dearivy.reminded' // the day (YYYY-MM-DD) of the last reminder on this device
const CACHE = 'dearivy-reminder'
const ENTRY = '/__reminder'
const TAG = 'dearivy-reviews'
export const REVIEW_LINK = './?open=review'

const today = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const minutesOf = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + (m || 0) }
const reminded = () => { try { return localStorage.getItem(LAST) } catch { return null } }
const markReminded = () => { try { localStorage.setItem(LAST, today()) } catch { /* storage blocked */ } }

/** True once the reminder time has passed today and there are cards due that the student hasn't been told about. */
export function reminderDue(on: boolean, at: string, due: number, now = new Date(), last: string | null = null): boolean {
  if (!on || due <= 0 || last === today(now)) return false
  return now.getHours() * 60 + now.getMinutes() >= minutesOf(at)
}

/** Leaves the due dates for the service worker and asks the browser to wake it about twice a day. */
async function handOver(on: boolean, at: string, dueTimes: number[]) {
  try {
    const c = await caches.open(CACHE)
    // A reminder the service worker already gave today counts here too.
    const old = (await (await c.match(ENTRY))?.json().catch(() => null)) as { last?: string } | null
    if (old?.last === today()) markReminded()
    await c.put(ENTRY, new Response(JSON.stringify({ on, at, due: dueTimes.slice(0, 2000), last: reminded() }), { headers: { 'Content-Type': 'application/json' } }))
    const reg = await navigator.serviceWorker?.getRegistration()
    const sync = (reg as (ServiceWorkerRegistration & { periodicSync?: { register(tag: string, o: { minInterval: number }): Promise<void>; unregister(tag: string): Promise<void> } }) | undefined)?.periodicSync
    if (!sync) return
    if (on) await sync.register(TAG, { minInterval: 6 * 3_600_000 })
    else await sync.unregister(TAG)
  } catch { /* not supported here: reminders come while DearIvy is open */ }
}

/**
 * Returns the number of due cards to show a reminder for (0 when there is none), and a function to
 * dismiss it for today. `dueTimes` are the review dates of every card the student has studied.
 */
export function useReviewReminder(on: boolean, at: string, dueNow: number, dueTimes: number[], quiet: boolean): [number, () => void] {
  const [shown, setShown] = useState(0)
  useEffect(() => { void handOver(on, at, dueTimes) }, [on, at, dueTimes])
  useEffect(() => {
    const check = () => {
      // Not in the middle of a focus interval: the reminder waits for the break.
      if (quiet || !reminderDue(on, at, dueNow, new Date(), reminded())) return
      markReminded()
      setShown(dueNow)
      const text = `${dueNow} card${dueNow === 1 ? ' is' : 's are'} due for review today. A few minutes now keeps them fresh.`
      if (document.visibilityState !== 'visible') notify(text, TAG, REVIEW_LINK)
    }
    check()
    const id = window.setInterval(check, 60_000)
    return () => window.clearInterval(id)
  }, [on, at, dueNow, quiet])
  return [shown, () => setShown(0)]
}
