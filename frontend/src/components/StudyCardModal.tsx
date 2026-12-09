import { useEffect, useRef, useState } from 'react'
import type { Rating, StudyCard } from '../data/mock'
import type { RateResult } from '../learning/learner'
import { IvyMark } from './IvyMark'

const ratings: { key: Rating; label: string }[] = [
  { key: 'again', label: 'Again' },
  { key: 'hard', label: 'Hard' },
  { key: 'good', label: 'Good' },
  { key: 'easy', label: 'Easy' },
]

const levelText = { struggling: 'Struggling', progressing: 'Progressing', mastered: 'Mastered' }

interface Props {
  title: string
  topic: string
  cards: StudyCard[]
  struggling: boolean
  /** The next interval under each rating button, from the card's FSRS memory. */
  intervals: (card: StudyCard) => Record<Rating, string>
  onRate: (card: StudyCard, rating: Rating, revealMs: number) => RateResult
  /** Support actions for a Struggling topic (Table 4.15): read the part again, or with an extra Pomodoro. */
  onSupport: (action: 'reread' | 'extra-pomodoro' | null) => void
  onDone: () => void
}

/**
 * Study card pop-up (Figure 4.2b): question, Show answer, then four self-ratings. Each rating updates the
 * card's schedule and the topic's mastery straight away; the last screen shows the support plan (Figure 4.17).
 */
export function StudyCardModal({ title, topic, cards, struggling, intervals, onRate, onSupport, onDone }: Props) {
  const [i, setI] = useState(0)
  const [revealed, setRevealed] = useState(false)
  const [hint, setHint] = useState(false)
  const [result, setResult] = useState<RateResult | null>(null)
  const [finished, setFinished] = useState(false)
  const shownAt = useRef(0)
  const revealMs = useRef(0)
  const card = cards[i]
  useEffect(() => { shownAt.current = Date.now() }, [i])

  const reveal = () => { revealMs.current = Date.now() - shownAt.current; setRevealed(true) }
  const rate = (r: Rating) => {
    setResult(onRate(card, r, revealMs.current))
    if (i + 1 >= cards.length) return setFinished(true)
    setI(i + 1)
    setRevealed(false)
    setHint(false)
  }

  if (finished && result) {
    const pct = Math.round(result.mastery * 100)
    return (
      <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="card-sum">
        <div className="glass card-modal">
          <div className="card-top"><span>{title}</span><span>Tier {result.tier} of 5</span></div>
          <h3 id="card-sum" className="display card-q">
            <IvyMark mood={result.level === 'struggling' ? 'empathetic' : result.level === 'mastered' ? 'celebrate' : 'welcome'} size={22} />{' '}
            {topic}: {pct}% · {levelText[result.level]}
          </h3>
          {result.level === 'struggling' ? (
            <>
              <p className="card-a">This part needs a bit more time, and that’s fine. Your next cards will be more basic and come with hints, and the ones you missed will come back tomorrow.</p>
              <div className="card-actions">
                <button className="btn btn-ghost" onClick={() => { onSupport(null); onDone() }}>Not now</button>
                <button className="btn btn-ghost" onClick={() => { onSupport('reread'); onDone() }}>Read this part again</button>
                <button className="btn btn-accent" onClick={() => { onSupport('extra-pomodoro'); onDone() }} autoFocus>Add an extra Pomodoro</button>
              </div>
            </>
          ) : (
            <>
              <p className="card-a">
                {result.tierChange > 0
                  ? `Harder cards unlocked: your next ${topic} cards are tier ${result.tier}.`
                  : result.level === 'mastered'
                    ? 'You know this topic well. Its cards will come back less and less often.'
                    : `Saved. Your next review of these cards is in about ${result.nextDays} day${result.nextDays === 1 ? '' : 's'}.`}
              </p>
              <div className="card-actions"><button className="btn btn-accent" onClick={onDone} autoFocus>Back to studying</button></div>
            </>
          )}
        </div>
      </div>
    )
  }

  const iv = intervals(card)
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
            <button className="btn btn-accent" onClick={reveal}>Show answer</button>
          </div>
        ) : (
          <>
            <p className="card-a">{card.answer}</p>
            <p className="card-ask">How well did you recall it?</p>
            <div className="rating-row">
              {ratings.map((r) => (
                <button key={r.key} className={`rate rate-${r.key}`} onClick={() => rate(r.key)}>
                  <span>{r.label}</span>
                  <small>{iv[r.key]}</small>
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
