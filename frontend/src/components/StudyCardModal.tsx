import { useState } from 'react'
import type { Rating, StudyCard } from '../data/mock'
import { AnswerCheck } from './AnswerCheck'

interface Props {
  title: string
  cards: StudyCard[]
  struggling: boolean
  onRate: (card: StudyCard, rating: Rating) => void
  onDone: () => void
}

/** Study card pop-up (Figure 4.2b): the student types an answer and the system marks and rates it. */
export function StudyCardModal({ title, cards, struggling, onRate, onDone }: Props) {
  const [i, setI] = useState(0)
  const [checked, setChecked] = useState(false)
  const [hint, setHint] = useState(false)
  const card = cards[i]

  const rate = (r: Rating) => {
    onRate(card, r)
    if (i + 1 >= cards.length) return onDone()
    setI(i + 1)
    setChecked(false)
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
        {(struggling || hint) && !checked && <p className="card-hint">Hint: {card.hint}</p>}
        {!struggling && !hint && !checked && (
          <button className="btn btn-ghost btn-hint" onClick={() => setHint(true)}>Show hint</button>
        )}
        <AnswerCheck key={card.id} modelAnswer={card.answer} intervals={card.intervals}
          onChecked={setChecked} onRated={(r) => rate(r)} autoFocus />
      </div>
    </div>
  )
}
