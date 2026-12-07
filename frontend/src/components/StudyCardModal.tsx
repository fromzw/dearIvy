import { useState } from 'react'
import type { Rating, StudyCard } from '../data/mock'

const ratings: { key: Rating; label: string }[] = [
  { key: 'again', label: 'Again' },
  { key: 'hard', label: 'Hard' },
  { key: 'good', label: 'Good' },
  { key: 'easy', label: 'Easy' },
]

interface Props {
  title: string
  cards: StudyCard[]
  struggling: boolean
  onRate: (card: StudyCard, rating: Rating) => void
  onDone: () => void
}

/** Study card pop-up (Figure 4.2b): question, Show answer, then four self-ratings. */
export function StudyCardModal({ title, cards, struggling, onRate, onDone }: Props) {
  const [i, setI] = useState(0)
  const [revealed, setRevealed] = useState(false)
  const [hint, setHint] = useState(false)
  const card = cards[i]

  const rate = (r: Rating) => {
    onRate(card, r)
    if (i + 1 >= cards.length) return onDone()
    setI(i + 1)
    setRevealed(false)
    setHint(false)
  }

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="card-q">
      <div className="glass card-modal">
        <div className="card-top">
          <span>Check your understanding · {title}</span>
          <span>Card {i + 1} of {cards.length} · Tier {card.tier}</span>
        </div>
        <h3 id="card-q" className="display card-q">{card.question}</h3>
        {(struggling || hint) && !revealed && <p className="card-hint">Hint: {card.hint}</p>}
        {!revealed ? (
          <div className="card-actions">
            {!struggling && !hint && <button className="btn btn-ghost" onClick={() => setHint(true)}>Show hint</button>}
            <button className="btn btn-accent" onClick={() => setRevealed(true)}>Show answer</button>
          </div>
        ) : (
          <>
            <p className="card-a">{card.answer}</p>
            <p className="card-ask">How well did you recall it?</p>
            <div className="rating-row">
              {ratings.map((r) => (
                <button key={r.key} className={`rate rate-${r.key}`} onClick={() => rate(r.key)}>
                  <span>{r.label}</span>
                  <small>{card.intervals[r.key]}</small>
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
