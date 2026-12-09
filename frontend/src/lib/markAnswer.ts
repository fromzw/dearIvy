import { meRequest } from '../data/authApi'
import type { Grader } from '../learning/learner'
import { bandScore, overlapScore, type Verdict } from './grade'

export interface Marked { score: number; feedback: string; by: Grader }

const GRADE_TIMEOUT_MS = 8000

/**
 * Marks a typed answer against the card's model answer. A logged-in student's answer is marked on its
 * meaning by the server's grader; otherwise, or if that fails, by word overlap on the device.
 */
export async function markAnswer(question: string, modelAnswer: string, answer: string): Promise<Marked> {
  const text = answer.trim()
  if (!text) return { score: 0, feedback: '', by: 'words' }
  if (typeof navigator === 'undefined' || navigator.onLine !== false) {
    try {
      const r = await meRequest('/grade', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question, model: modelAnswer, answer: text }),
        signal: AbortSignal.timeout(GRADE_TIMEOUT_MS),
      })
      if (r?.ok) {
        const out = (await r.json().catch(() => null)) as { verdict?: Verdict; score?: number; feedback?: string } | null
        if (out && (out.verdict === 'correct' || out.verdict === 'partial' || out.verdict === 'incorrect')) {
          return { score: bandScore(out.verdict, Number(out.score)), feedback: typeof out.feedback === 'string' ? out.feedback : '', by: 'model' }
        }
      }
    } catch { /* offline or too slow: mark it here */ }
  }
  return { score: overlapScore(modelAnswer, text), feedback: '', by: 'words' }
}
