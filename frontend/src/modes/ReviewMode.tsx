import { useEffect } from 'react'
import { AnswerCheck } from '../components/AnswerCheck'
import { IvyMark } from '../components/IvyMark'
import type { Rating } from '../data/mock'
import type { ReviewCard } from '../data/sample'

interface Props {
  queue: ReviewCard[]
  done: number
  onRate: (card: ReviewCard, r: Rating) => void
  onRevealChange: (revealed: boolean) => void
  onBack: () => void
}

/**
 * Review mode (Figure 4.4): the daily queue one card at a time. The student types an
 * answer and the system marks and rates it. Keyboard: Enter checks, Enter again moves on.
 */
export function ReviewMode({ queue, done, onRate, onRevealChange, onBack }: Props) {
  const card = queue[done]
  const total = queue.length

  useEffect(() => { onRevealChange(false) }, [done, onRevealChange])
  const rate = (r: Rating) => { onRevealChange(false); onRate(card, r) }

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
        <AnswerCheck key={card.id} modelAnswer={card.answer} intervals={card.intervals}
          onChecked={onRevealChange} onRated={(r) => rate(r)} autoFocus />
      </article>
    </div>
  )
}
