import { useEffect, useState } from 'react'
import { notify } from '../lib/alerts.ts'
import type { StudyReminder } from '../lib/studyRules.ts'

// Study reminders: the student picks their own times (as many as they want) and which days,
// and Ivy tells them it's time to study. Works while DearIvy is open, with a system
// notification too if the tab is in the background.

const FIRED = 'dearivy.studyReminded' // { [reminder id]: 'YYYY-MM-DD' } so each one only goes off once a day
const LATE_MIN = 30 // if DearIvy opens more than 30 min after the time, skip it, it's too late to be useful

const today = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const minutesOf = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + (m || 0) }
const readFired = (): Record<string, string> => { try { return JSON.parse(localStorage.getItem(FIRED) ?? '{}') ?? {} } catch { return {} } }
const saveFired = (f: Record<string, string>) => { try { localStorage.setItem(FIRED, JSON.stringify(f)) } catch { /* storage blocked */ } }

export const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

/** The reminders that should go off right now (time reached today, on a picked day, not already done today). */
export function remindersDue(list: StudyReminder[], now = new Date(), fired: Record<string, string> = {}): StudyReminder[] {
  const mins = now.getHours() * 60 + now.getMinutes()
  return list.filter((r) => {
    if (!r.on || !r.days.includes(now.getDay()) || fired[r.id] === today(now)) return false
    const at = minutesOf(r.at)
    return mins >= at && mins - at <= LATE_MIN
  })
}

/** The next time any reminder goes off, for the settings note. null if none are on. */
export function nextReminder(list: StudyReminder[], now = new Date()): Date | null {
  let best: Date | null = null
  for (const r of list) {
    if (!r.on || !r.days.length) continue
    for (let add = 0; add <= 7; add++) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + add, ...r.at.split(':').map(Number) as [number, number])
      if (d > now && r.days.includes(d.getDay())) { if (!best || d < best) best = d; break }
    }
  }
  return best
}

/**
 * Returns the reminder to show (or null) and a function to close it. `quiet` holds reminders back
 * during a focus interval since the student is already studying then.
 */
export function useStudyReminders(list: StudyReminder[], quiet: boolean): [StudyReminder | null, () => void] {
  const [shown, setShown] = useState<StudyReminder | null>(null)
  useEffect(() => {
    const check = () => {
      const fired = readFired()
      const due = remindersDue(list, new Date(), fired)
      if (!due.length) return
      // mark them all as done even if focus is on, no point nagging after the session
      for (const r of due) fired[r.id] = today()
      saveFired(fired)
      if (quiet) return
      const r = due[due.length - 1]
      setShown(r)
      if (document.visibilityState !== 'visible') notify(r.label ? `Time to study: ${r.label}` : 'Time to study! Ivy is ready when you are.', 'dearivy-study', './')
    }
    check()
    const id = window.setInterval(check, 30_000)
    return () => window.clearInterval(id)
  }, [list, quiet])
  return [shown, () => setShown(null)]
}
