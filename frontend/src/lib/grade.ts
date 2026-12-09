import type { Rating } from '../data/mock'

/**
 * Typed-answer marking until the grading endpoint exists. Mirrors the
 * backend's fallback grader and rating rules (backend/app/engines/answer_grader.py,
 * grading.py): word-overlap score in [0, 1], then score + time -> rating.
 * With the API connected, the trained grader's score replaces `overlapScore`.
 */
const STOP = new Set(('a an the of to in on at for and or is are was were be been it its this that these those ' +
  'with as by from into than then so if not no do does did').split(' '))

const tokens = (t: string) => (t.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((w) => !STOP.has(w))

export function overlapScore(modelAnswer: string, answer: string): number {
  const ref = tokens(modelAnswer)
  const ans = tokens(answer)
  if (!ref.length || !ans.length) return 0
  const count = new Map<string, number>()
  ref.forEach((w) => count.set(w, (count.get(w) ?? 0) + 1))
  let common = 0
  for (const w of ans) {
    const n = count.get(w) ?? 0
    if (n > 0) { common++; count.set(w, n - 1) }
  }
  if (!common) return 0
  const p = common / ans.length
  const r = common / ref.length
  return (2 * p * r) / (p + r)
}

export const GRADING = { correctAt: 0.75, partialAt: 0.45, fastSecondsPerWord: 1.5, minFastSeconds: 4 }

export function toRating(score: number, seconds: number, modelAnswer: string): Rating {
  if (score < GRADING.partialAt) return 'again'
  if (score < GRADING.correctAt) return 'hard'
  const words = Math.max(modelAnswer.trim().split(/\s+/).length, 1)
  const fast = Math.max(GRADING.minFastSeconds, GRADING.fastSecondsPerWord * words)
  return seconds <= fast ? 'easy' : 'good'
}

export type Verdict = 'correct' | 'partial' | 'incorrect'
export const verdictOf = (r: Rating): Verdict => (r === 'again' ? 'incorrect' : r === 'hard' ? 'partial' : 'correct')
