// Stand-in for the FastAPI backend so the UI can be clicked through today.
// In Sprint 1 these become fetch() calls; the real maths lives in backend/app/engines.
import type { Rating } from './mock'

let mastery = 0.3
const recent: Rating[] = []
const P = { t: 0.15, g: 0.2, s: 0.1 }

export type SupportLevel = 'struggling' | 'progressing' | 'mastered'

export function rateCard(rating: Rating): { mastery: number; level: SupportLevel } {
  const correct = rating !== 'again'
  const post = correct
    ? (mastery * (1 - P.s)) / (mastery * (1 - P.s) + (1 - mastery) * P.g)
    : (mastery * P.s) / (mastery * P.s + (1 - mastery) * (1 - P.g))
  mastery = Math.min(0.999, Math.max(0.001, post + (1 - post) * P.t))
  recent.push(rating)
  const agains = recent.slice(-3).filter((r) => r === 'again').length
  const level: SupportLevel = mastery < 0.4 || agains >= 2 ? 'struggling' : mastery >= 0.95 ? 'mastered' : 'progressing'
  return { mastery, level }
}

export function topicState() {
  return { mastery, level: 'progressing' as SupportLevel }
}

/** Account > Reset learning progress: back to the BKT prior (resetToPrior in the class diagram). */
export function resetTopic() {
  mastery = 0.3
  recent.length = 0
  return { mastery, level: 'progressing' as SupportLevel }
}
