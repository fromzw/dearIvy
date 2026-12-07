import { useEffect, useState } from 'react'
import { ivyQuotes } from '../data/sample'
import { Chevron } from './Icons'

/** Day of the year, so each day opens on a different quote. */
function dayIndex() {
  const now = new Date()
  return Math.floor((now.getTime() - new Date(now.getFullYear(), 0, 0).getTime()) / 86_400_000)
}

/**
 * Ivy's motivation card. Opens on the day's quote, moves to the next one every 30 seconds
 * (paused while hovered), and can be stepped through by hand.
 */
export function QuoteCard({ compact = false }: { compact?: boolean }) {
  const [i, setI] = useState(() => dayIndex() % ivyQuotes.length)
  const [hold, setHold] = useState(false)
  const next = () => setI(n => (n + 1) % ivyQuotes.length)

  useEffect(() => {
    if (hold) return
    const t = window.setInterval(next, 30_000)
    return () => window.clearInterval(t)
  }, [hold])

  return (
    <figure className={`zone z-tr glass quote ${compact ? 'compact' : ''}`} onMouseEnter={() => setHold(true)} onMouseLeave={() => setHold(false)}>
      <span className="quote-label"><span className="quote-dot" />Daily motivation</span>
      <blockquote key={i} className="display quote-text">{ivyQuotes[i]}</blockquote>
      <figcaption className="quote-foot">
        <span className="quote-by">Ivy</span>
        <span className="quote-count">{i + 1} / {ivyQuotes.length}</span>
        <button className="icon-btn plain sm quote-next" onClick={next} aria-label="Next quote"><Chevron size={16} /></button>
      </figcaption>
      <span className="quote-timer" key={`t${i}-${hold}`} data-paused={hold || undefined} />
    </figure>
  )
}
