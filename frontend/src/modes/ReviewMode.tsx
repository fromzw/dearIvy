import { useEffect, useState } from 'react'
import { IvyMark } from '../components/IvyMark'
import type { Rating } from '../data/mock'
import type { ReviewCard } from '../data/sample'

const ratings: { key: Rating; label: string }[] = [
  { key: 'again', label: 'Again' },
  { key: 'hard', label: 'Hard' },
  { key: 'good', label: 'Good' },
  { key: 'easy', label: 'Easy' },
]

interface Props {
  queue: ReviewCard[]
  done: number
  onRate: (card: ReviewCard, r: Rating) => void
  onRevealChange: (revealed: boolean) => void
  onBack: () => void
}

/**
 * Review mode (Figure 4.4): the daily queue one card at a time, reveal then rate.
 * Keyboard: Space shows the answer, 1 to 4 rate it.
 */
export function ReviewMode({ queue, done, onRate, onRevealChange, onBack }: Props) {
  const [revealed, setRevealed] = useState(false)
  const card = queue[done]
  const total = queue.length

  const reveal = (v: boolean) => { setRevealed(v); onRevealChange(v) }
  const rate = (r: Rating) => { onRate(card, r); reveal(false) }

  useEffect(() => {
    if (!card) return
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea')) return
      if (!revealed && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); reveal(true) }
      if (revealed && ['1', '2', '3', '4'].includes(e.key)) rate(ratings[+e.key - 1].key)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  if (!card) {
    return (
      <div className="review-done glass">
        <IvyMark mood="celebrate" size={44} />
        <h2 className="display">All caught up</h2>
        <p className="muted">You reviewed {total} cards today. The next ones are due tomorrow.</p>
        <button className="btn btn-accent" onClick={onBack}>Back to focus</button>
      </div>
    )
  }

  return (
    <div className="review">
      <div className="review-head">
        <span>Daily review</span>
        <span>{total - done} of {total} due</span>
      </div>
      <div className="review-track" aria-hidden="true">
        {queue.map((q, i) => <i key={q.id} className={i < done ? 'on' : i === done ? 'now' : ''} />)}
      </div>
      <article key={card.id} className="glass review-card" aria-live="polite">
        <p className="review-meta">{card.topic} · Tier {card.tier}</p>
        <h2 className="display review-q">{card.question}</h2>
        {revealed ? (
          <>
            <hr />
            <p className="review-a">{card.answer}</p>
          </>
        ) : (
          <div className="review-reveal">
            <span className="muted small">Try to recall it first · <kbd>Space</kbd> to reveal</span>
            <button className="btn btn-accent" onClick={() => reveal(true)} autoFocus>Show answer</button>
          </div>
        )}
      </article>
      {revealed && (
        <div className="rating-row review-rates">
          {ratings.map((r, i) => (
            <button key={r.key} className={`rate glass rate-${r.key}`} onClick={() => rate(r.key)} aria-keyshortcuts={String(i + 1)}>
              <kbd>{i + 1}</kbd>
              <span>{r.label}</span>
              <small>{card.intervals[r.key]}</small>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
