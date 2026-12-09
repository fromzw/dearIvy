import { useEffect, useRef, useState } from 'react'
import type { Rating } from '../data/mock'
import { overlapScore, toRating, verdictOf } from '../lib/grade'

const verdictText = { correct: 'Correct', partial: 'Partly right', incorrect: 'Not quite' } as const
const ratingText: Record<Rating, string> = { again: 'Again', hard: 'Hard', good: 'Good', easy: 'Easy' }

interface Props {
  modelAnswer: string
  intervals: Record<Rating, string>
  /** Called once the student moves on, with the rating used for scheduling. */
  onRated: (rating: Rating, detail: { systemRating: Rating; score: number; seconds: number; overridden: boolean; answer: string }) => void
  onChecked?: (checked: boolean) => void
  autoFocus?: boolean
}

/**
 * The student types an answer; the system marks it against the model answer and
 * turns the mark and the time taken into the rating (no self-rating).
 * "I was right" overrules a wrong mark; the system's own rating is still logged.
 */
export function AnswerCheck({ modelAnswer, intervals, onRated, onChecked, autoFocus }: Props) {
  const [text, setText] = useState('')
  const [result, setResult] = useState<{ rating: Rating; score: number; seconds: number } | null>(null)
  const started = useRef(Date.now())
  const nextRef = useRef<HTMLButtonElement>(null)

  useEffect(() => { if (result) nextRef.current?.focus() }, [result])

  const check = () => {
    const seconds = (Date.now() - started.current) / 1000
    const score = text.trim() ? overlapScore(modelAnswer, text) : 0
    setResult({ rating: toRating(score, seconds, modelAnswer), score, seconds })
    onChecked?.(true)
  }

  const finish = (overridden: boolean) => {
    if (!result) return
    const rating: Rating = overridden ? 'good' : result.rating
    onRated(rating, { systemRating: result.rating, score: result.score, seconds: result.seconds, overridden, answer: text })
  }

  if (!result) {
    return (
      <form className="answer-form" onSubmit={(e) => { e.preventDefault(); check() }}>
        <label className="sr-only" htmlFor="answer-box">Your answer</label>
        <textarea
          id="answer-box"
          className="answer-box"
          rows={3}
          value={text}
          autoFocus={autoFocus}
          placeholder="Type your answer…"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); check() } }}
        />
        <div className="card-actions">
          <button type="button" className="btn btn-ghost" onClick={check}>I don't know</button>
          <button type="submit" className="btn btn-accent" disabled={!text.trim()}>Check answer</button>
        </div>
      </form>
    )
  }

  const verdict = verdictOf(result.rating)
  return (
    <div className={`answer-result verdict-${verdict}`} aria-live="polite">
      <p className="verdict">
        <strong>{verdictText[verdict]}</strong>
        <span className="muted small"> · rated {ratingText[result.rating]}, next review {intervals[result.rating]}</span>
      </p>
      {text.trim() && <p className="your-answer"><span className="muted small">You wrote</span><br />{text}</p>}
      <p className="card-a">{modelAnswer}</p>
      <div className="card-actions">
        {verdict !== 'correct' && (
          <button className="btn btn-ghost" onClick={() => finish(true)}>I was right</button>
        )}
        <button ref={nextRef} className="btn btn-accent" onClick={() => finish(false)}>Next</button>
      </div>
    </div>
  )
}
