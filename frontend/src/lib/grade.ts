import type { Rating } from '../data/mock'

/**
 * Marking a typed answer. For a logged-in student the server's grader marks it on meaning
 * (functions/lib/grade.ts, POST /api/me/grade); offline, as a guest, or if the grader doesn't answer,
 * the word-overlap score below marks it here. Mirrors the backend's fallback grader and rating
 * rules (backend/app/engines/answer_grader.py, grading.py): a score in [0, 1], then score + time -> rating.
 * The student never rates themselves.
 */
const STOP = new Set(('a an the of to in on at for and or is are was were be been it its this that these those ' +
  'with as by from into than then so if not no do does did').split(' '))

/** A light stem, so "recalls", "recalled" and "recalling" count as the same word as "recall". */
export function stem(w: string): string {
  if (w.length <= 4) return w
  for (const end of ['ations', 'ation', 'ings', 'ing', 'ies', 'ied', 'ers', 'er', 'ed', 'es', 'ly', 's']) {
    if (w.endsWith(end) && w.length - end.length >= 3) {
      const base = w.slice(0, -end.length)
      return end === 'ies' || end === 'ied' ? `${base}y` : base
    }
  }
  return w
}

const tokens = (t: string) => (t.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => !STOP.has(w)).map(stem)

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

/** Keeps a grader's score inside the band of its verdict, so the score and the verdict always agree. */
export function bandScore(verdict: Verdict, score: number): number {
  const s = Number.isFinite(score) ? Math.min(1, Math.max(0, score)) : 0.5
  if (verdict === 'correct') return Math.max(GRADING.correctAt, s)
  if (verdict === 'partial') return Math.min(GRADING.correctAt - 0.01, Math.max(GRADING.partialAt, s))
  return Math.min(GRADING.partialAt - 0.01, s)
}
export const verdictOf = (r: Rating): Verdict => (r === 'again' ? 'incorrect' : r === 'hard' ? 'partial' : 'correct')
