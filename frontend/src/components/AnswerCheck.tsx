import { useEffect, useRef, useState } from 'react'
import type { Rating } from '../data/mock'
import type { Grader } from '../learning/learner'
import { toRating, verdictOf } from '../lib/grade'
import { markAnswer } from '../lib/markAnswer'

const verdictText = { correct: 'Correct', partial: 'Partly right', incorrect: 'Not quite' } as const
const ratingText: Record<Rating, string> = { again: 'Again', hard: 'Hard', good: 'Good', easy: 'Easy' }

export interface AnswerDetail { score: number; seconds: number; answer: string; by: Grader }

interface Props {
  question: string
  modelAnswer: string
  intervals: Record<Rating, string>
  /** Called once the student moves on, with the rating the system worked out from their answer. */
  onRated: (rating: Rating, detail: AnswerDetail) => void
  onChecked?: (checked: boolean) => void
  autoFocus?: boolean
}

/**
 * The student types an answer and DearIvy marks it against the model answer, on meaning when the
 * server's grader is reachable and by word overlap otherwise. The mark and the time taken become the
 * rating (FR7): the student never rates their own recall, and can't change the mark.
 */
export function AnswerCheck({ question, modelAnswer, intervals, onRated, onChecked, autoFocus }: Props) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<{ rating: Rating; score: number; seconds: number; feedback: string; by: Grader } | null>(null)
  const started = useRef(Date.now())
  const nextRef = useRef<HTMLButtonElement>(null)

  useEffect(() => { if (result) nextRef.current?.focus() }, [result])

  const check = async (answer: string) => {
    if (busy) return
    // The time to answer stops when the student submits, not when the mark comes back.
    const seconds = (Date.now() - started.current) / 1000
    setBusy(true)
    const m = await markAnswer(question, modelAnswer, answer)
    setBusy(false)
    setResult({ rating: toRating(m.score, seconds, modelAnswer), score: m.score, seconds, feedback: m.feedback, by: m.by })
    onChecked?.(true)
  }

  const finish = () => {
    if (!result) return
    onRated(result.rating, { score: result.score, seconds: result.seconds, answer: text, by: result.by })
  }

  if (!result) {
    return (
      <form className="answer-form" onSubmit={(e) => { e.preventDefault(); if (text.trim()) void check(text) }}>
        <label className="sr-only" htmlFor="answer-box">Your answer</label>
        <textarea
          id="answer-box"
          className="answer-box"
          rows={3}
          value={text}
          autoFocus={autoFocus}
          readOnly={busy}
          placeholder="Type your answer…"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (text.trim()) void check(text) } }}
        />
        <div className="card-actions">
          <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => { setText(''); void check('') }}>I don't know</button>
          <button type="submit" className="btn btn-accent" disabled={!text.trim() || busy}>{busy ? 'Marking…' : 'Check answer'}</button>
        </div>
      </form>
    )
  }

  const verdict = verdictOf(result.rating)
  return (
    <div className={`answer-result verdict-${verdict}`} aria-live="polite">
      <p className="verdict">
        <strong>{verdictText[verdict]}</strong>
        <span className="muted small"> · {ratingText[result.rating]}, next review in {intervals[result.rating]}</span>
      </p>
      {result.feedback && <p className="answer-feedback">{result.feedback}</p>}
      {text.trim() && <p className="your-answer"><span className="muted small">You wrote</span><br />{text}</p>}
      <p className="card-a"><span className="muted small">Model answer</span><br />{modelAnswer}</p>
      <p className="muted small mark-note">{result.by === 'model' ? 'Marked on meaning against the model answer.' : 'Marked by matching the key words of the model answer.'}</p>
      <div className="card-actions">
        <button ref={nextRef} className="btn btn-accent" onClick={finish}>Next</button>
      </div>
    </div>
  )
}
