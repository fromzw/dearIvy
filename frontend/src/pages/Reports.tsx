import type { Rating } from '../data/mock'
import type { Activity } from '../learning/learner'

const labels: Record<Rating, string> = { again: 'Again', hard: 'Hard', good: 'Good', easy: 'Easy' }
const days = ['M', 'T', 'W', 'T', 'F', 'S', 'S']
const fullDays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

/** What to try next, from how the week's typed answers were marked. */
function nextStep(r: Record<Rating, number>, total: number): string {
  if (!total) return 'Answer a few study cards this week and I’ll suggest what to work on next.'
  const top = (Object.keys(labels) as Rating[]).reduce((a, b) => (r[b] > r[a] ? b : a))
  if (top === 'again') return 'Most of your answers this week were marked Again, so these cards are still new to you. Reread the parts before reviewing, and keep each review session short.'
  if (top === 'hard') return 'Most of your answers were partly right (Hard). Check what the model answers add to yours, and use the hints on Struggling topics.'
  if (top === 'good') return 'Most of your answers were correct (Good), so your review intervals are growing. Keep the daily review short and steady.'
  return 'Most of your answers were correct and quick (Easy). Your cards are spacing out well, so this is a good week to add new notes.'
}

/** Weekly report (Figure 4.13): this week's focus time and how the student's answers were marked, from the student's own record. */
export function Reports({ week }: { week: Activity }) {
  const mins = week.focusWeek.map((m) => Math.round(m))
  const max = Math.max(1, ...mins)
  const ratings = (Object.keys(labels) as Rating[]).map((k) => [k, week.ratingsWeek[k]] as const)
  const rated = ratings.reduce((a, [, n]) => a + n, 0)
  const rmax = Math.max(1, ...ratings.map(([, n]) => n))
  const total = mins.reduce((a, b) => a + b, 0)
  const best = mins.indexOf(Math.max(...mins))
  return (
    <>
      <div className="report-grid">
        <figure className="tile">
          <figcaption>Focus minutes this week</figcaption>
          <div className="week-bars" role="img" aria-label={`Focus minutes: ${mins.map((m, i) => `${fullDays[i]} ${m}`).join(', ')}`}>
            {mins.map((m, i) => (
              <div key={i} className="wb" title={`${fullDays[i]}: ${m} min`}>
                <span style={{ height: `${Math.max(2, (m / max) * 100)}%` }} />
                <small>{days[i]}</small>
              </div>
            ))}
          </div>
          <p className="tile-note">{total
            ? `${Math.floor(total / 60)} h ${total % 60} m in ${week.pomodorosWeek} Pomodoro${week.pomodorosWeek === 1 ? '' : 's'}. ${fullDays[best]} was your longest day.`
            : 'No focus intervals finished yet this week. Start one in Focus mode.'}</p>
        </figure>
        <figure className="tile">
          <figcaption>Answers marked this week</figcaption>
          <ul className="hbars">
            {ratings.map(([k, n]) => (
              <li key={k}><span>{labels[k]}</span><span className="bar"><span style={{ width: `${(n / rmax) * 100}%` }} /></span><span>{n}</span></li>
            ))}
          </ul>
          <p className="tile-note">{week.resetsWeek
            ? `${week.resetsWeek} focus interval${week.resetsWeek === 1 ? ' was' : 's were'} reset this week.`
            : 'No focus intervals were reset this week.'}</p>
        </figure>
      </div>
      <p className="muted small report-next">Next step: {nextStep(week.ratingsWeek, rated)}</p>
    </>
  )
}
