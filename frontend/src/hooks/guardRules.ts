/**
 * When the focus guard applies (Section 4.8.7). The Focus guard setting covers every guard behaviour, on the laptop
 * and on the paired phone: leaving the study page, opening DearIvy on another device or tab, leaving the phone's
 * timer, and needing a paired phone at all. With it off, none of them reset the interval or put a lecture or review
 * on hold, and every mode works without pairing.
 */
export type GuardMode = 'focus' | 'lecture' | 'review' | 'ivy'

/** The laptop's guard: on during a running focus interval, except in Ivy mode, the relaxed one (Section 4.2.3). */
export function laptopGuardActive(guardOn: boolean, mode: GuardMode, running: boolean, phase: string): boolean {
  return guardOn && mode !== 'ivy' && running && phase === 'focus'
}

/** Pairing a phone is needed for Focus, Lecture and Review only while the Focus guard is on. Ivy mode never needs one. */
export function needsPhone(guardOn: boolean, mode: GuardMode, paired: boolean): boolean {
  return guardOn && mode !== 'ivy' && !paired
}

/** Whether leaving the phone's timer counts against the student. The phone is free in Ivy mode, in a break, and
 * whenever the Focus guard is off. */
export function phoneFree(guardOn: boolean, mode: GuardMode, running: boolean, phase: string): boolean {
  return !guardOn || mode === 'ivy' || (phase !== 'focus' && (running || mode === 'focus'))
}

/** The phone's own guard follows the laptop's setting. A laptop page from before the setting was sent says
 * nothing, which keeps the guard on as it always was. */
export function phoneGuardOn(state: { guard?: boolean } | null | undefined): boolean {
  return state?.guard !== false
}
