import type { Rating } from '../data/mock'
import { week } from '../data/sample'

const labels: Record<Rating, string> = { again: 'Again', hard: 'Hard', good: 'Good', easy: 'Easy' }

/** Weekly report (Figure 4.13). Sample values until AnalyticsReportService exists. */
export function Reports({ extraRatings }: { extraRatings: Record<Rating, number> }) {
  const max = Math.max(...week.focusMinutes)
  const ratings = (Object.keys(labels) as Rating[]).map((k) => [k, week.ratings[k] + extraRatings[k]] as const)
  const rmax = Math.max(...ratings.map(([, n]) => n))
  const total = week.focusMinutes.reduce((a, b) => a + b, 0)
  const best = week.focusMinutes.indexOf(max)
  const fullDays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
  return (
    <>
      <div className="report-grid">
        <figure className="tile">
          <figcaption>Focus minutes this week</figcaption>
          <div className="week-bars" role="img" aria-label={`Focus minutes: ${week.focusMinutes.map((m, i) => `${fullDays[i]} ${m}`).join(', ')}`}>
            {week.focusMinutes.map((m, i) => (
              <div key={i} className="wb" title={`${fullDays[i]}: ${m} min`}>
                <span style={{ height: `${Math.max(2, (m / max) * 100)}%` }} />
                <small>{week.days[i]}</small>
              </div>
            ))}
          </div>
          <p className="tile-note">{Math.floor(total / 60)} h {total % 60} m in {week.pomodoros} Pomodoros. {fullDays[best]} was your longest day.</p>
        </figure>
        <figure className="tile">
          <figcaption>Self-ratings this week</figcaption>
          <ul className="hbars">
            {ratings.map(([k, n]) => (
              <li key={k}><span>{labels[k]}</span><span className="bar"><span style={{ width: `${(n / rmax) * 100}%` }} /></span><span>{n}</span></li>
            ))}
          </ul>
          <p className="tile-note">{week.resets} focus intervals were reset this week.</p>
        </figure>
      </div>
      <p className="muted small report-next">Next step: Good was your most common rating, so your review intervals are growing. Keep the daily review short and steady.</p>
    </>
  )
}
