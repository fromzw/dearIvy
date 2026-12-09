import { IvyMark } from '../components/IvyMark'
import type { Topic } from '../data/sample'
import type { Activity } from '../learning/learner'

const levelText = { new: 'Not started', struggling: 'Struggling', progressing: 'Progressing', mastered: 'Mastered' }

function hm(minutes: number) {
  const min = Math.round(minutes)
  const h = Math.floor(min / 60)
  return h ? `${h} h ${min % 60} m` : `${min} m`
}

export function dashboardTitle(hour: number, name?: string) {
  const hello = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
  return name ? `${hello}, ${name}` : hello
}

interface Props { topics: Topic[]; week: Activity; reviewsDue: number; onReview: () => void; parts: { done: number; total: number } }

/**
 * Dashboard (Figure 4.6): today at a glance, the student's study so far (O5: focus hours, sessions, parts
 * finished and card accuracy), and every topic's mastery with its support level in words.
 */
export function Dashboard({ topics, week, reviewsDue, onReview, parts }: Props) {
  // The next focus is the weakest topic the student has started; until then, the first one.
  const started = topics.filter((t) => t.level !== 'new')
  const next = [...started].sort((a, b) => a.mastery - b.mastery)[0] ?? topics[0]
  return (
    <>
      <div className="stats">
        <div className="stat"><small>Focus today</small><strong className="display">{hm(week.focusToday)}</strong></div>
        <div className="stat"><small>Study streak</small><strong className="display">{week.streak} day{week.streak === 1 ? '' : 's'}</strong>
          <span className="streak" aria-hidden="true">{['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <i key={i} className={week.studiedWeek[i] ? 'on' : ''}>{d}</i>)}</span></div>
        <button className="stat" onClick={onReview}><small>Reviews due</small><strong className="display">{reviewsDue}</strong></button>
        <div className="stat"><small>Cards this week</small><strong className="display">{week.cardsWeek}</strong></div>
      </div>
      <p className="section-label">So far</p>
      <div className="stats stats-total">
        <div className="stat"><small>Focus time</small><strong className="display">{hm(week.focusTotal)}</strong></div>
        <div className="stat"><small>Focus sessions</small><strong className="display">{week.sessions}</strong></div>
        <div className="stat"><small>Parts finished</small><strong className="display">{parts.done}<span className="of"> / {parts.total}</span></strong></div>
        <div className="stat" title="Ratings other than Again, out of every card you've rated"><small>Cards recalled</small>
          <strong className="display">{week.accuracy === null ? '–' : `${Math.round(week.accuracy * 100)}%`}</strong></div>
      </div>
      <p className="section-label">Topics</p>
      {!topics.length && <p className="muted small">Your topics show here once you upload notes under Notes &amp; cards.</p>}
      <ul className="topics">
        {topics.map((t) => (
          <li key={t.id} className={`t-${t.level}`}>
            <span>{t.name}</span>
            <span className="bar" role="meter" aria-valuenow={Math.round(t.mastery * 100)} aria-valuemin={0} aria-valuemax={100} aria-label={`${t.name} mastery`}>
              <span style={{ width: `${t.mastery * 100}%` }} />
            </span>
            <span className="small topic-val" title={`Card difficulty tier ${t.tier} of 5`}><b>{Math.round(t.mastery * 100)}%</b> <span className={`lvl lvl-${t.level}`}>{levelText[t.level]}</span></span>
          </li>
        ))}
      </ul>
      {next && (
        <p className="ivy-note"><IvyMark mood="empathetic" size={18} />{' '}
          {next.level === 'new' ? `Start with ${next.name}: finish a part and I’ll check in with a few cards.`
            : next.level === 'struggling' ? `${next.name} is your next focus. I’ll add hints and suggest an extra Pomodoro there.`
              : next.level === 'mastered' ? 'Every topic you’ve started is mastered. Time for something new?'
                : `${next.name} is your next focus. A review or another part will lift it.`}
        </p>
      )}
    </>
  )
}
