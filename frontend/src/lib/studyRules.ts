// rules for the custom timer and study reminders, kept apart from prefs.ts so the tests can load them

// a study reminder the student sets: a time, which days, and an optional note like "maths revision"
export interface StudyReminder { id: string; at: string; days: number[]; label: string; on: boolean }

// custom timer limits, so nobody types 0 or 999 minutes
export const timerLimits = { focusMin: [1, 180], shortMin: [1, 60], longMin: [1, 90], longEvery: [1, 12] } as const
export type TimerKey = keyof typeof timerLimits
export const clampTimer = (k: TimerKey, v: number) => {
  const [lo, hi] = timerLimits[k]
  return Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : null
}
export const isHHMM = (t: unknown): t is string => typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t)
export const cleanReminders = (xs: unknown): StudyReminder[] => !Array.isArray(xs) ? [] : xs
  .filter((r) => r && isHHMM(r.at))
  .map((r, i) => ({
    id: typeof r.id === 'string' ? r.id : `r${i}-${r.at}`,
    at: r.at,
    days: Array.isArray(r.days) ? [...new Set<number>(r.days.filter((d: unknown) => Number.isInteger(d) && (d as number) >= 0 && (d as number) <= 6))].sort() : [0, 1, 2, 3, 4, 5, 6],
    label: typeof r.label === 'string' ? r.label.slice(0, 60) : '',
    on: r.on !== false,
  }))
