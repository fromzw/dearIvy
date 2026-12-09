import { useEffect } from 'react'
import { AnswerCheck, type AnswerDetail } from '../components/AnswerCheck'
import { IvyMark } from '../components/IvyMark'
import type { Rating } from '../data/mock'
import type { ReviewCard } from '../data/sample'

interface Props {
  queue: ReviewCard[]
  done: number
  /** The next interval for each rating, from the card's FSRS memory. */
  intervals: (card: ReviewCard) => Record<Rating, string>
  /** Cards of a Struggling topic show their hint (Section 4.6.4). */
  struggling: (card: ReviewCard) => boolean
  onRate: (card: ReviewCard, r: Rating, detail: AnswerDetail) => void
  onRevealChange: (revealed: boolean) => void
  onBack: () => void
}

/**
 * Review mode (Figure 4.4): the daily queue one card at a time. The student types an
 * answer and the system marks and rates it. Keyboard: Enter checks, Enter again moves on.
 */
export function ReviewMode({ queue, done, intervals, struggling, onRate, onRevealChange, onBack }: Props) {
  const card = queue[done]
  const total = queue.length

  useEffect(() => { onRevealChange(false) }, [done, onRevealChange])
  const rate = (r: Rating, detail: AnswerDetail) => { onRevealChange(false); onRate(card, r, detail) }

  if (!card) {
    return (
      <div className="review-done glass">
        <IvyMark mood="celebrate" size={44} />
        <h2 className="display">All caught up</h2>
        <p className="muted">{total ? `You reviewed ${total} card${total === 1 ? '' : 's'}. ` : 'Nothing is due right now. '}Each card comes back when you’re about to forget it.</p>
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
        {struggling(card) && card.hint && <p className="card-hint">Hint: {card.hint}</p>}
        <AnswerCheck key={card.id} question={card.question} modelAnswer={card.answer} intervals={intervals(card)}
          onChecked={onRevealChange} onRated={rate} autoFocus />
      </article>
    </div>
  )
}
