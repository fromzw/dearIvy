import { useState } from 'react'
import { IvyMark } from '../components/IvyMark'
import type { Topic } from '../data/sample'
import { retrievability, SUPPORT } from '../learning/engines'
import type { Activity, LearnerState, LogEntry } from '../learning/learner'

const levelText = { new: 'Not started', struggling: 'Struggling', progressing: 'Progressing', mastered: 'Mastered' }
const markText = { again: 'Not quite', hard: 'Partly right', good: 'Correct', easy: 'Correct, quick' } as const
const markClass = { again: 'incorrect', hard: 'partial', good: 'correct', easy: 'correct' } as const

function hm(minutes: number) {
  const min = Math.round(minutes)
  const h = Math.floor(min / 60)
  return h ? `${h} h ${min % 60} m` : `${min} m`
}

const pct = (x: number) => `${Math.round(x * 100)}%`
const shortDate = (ms: number) => new Date(ms).toLocaleDateString([], { day: 'numeric', month: 'short' })
const when = (ms: number) => new Date(ms).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
function untilText(ms: number, now: number) {
  const days = Math.round((ms - now) / 86_400_000)
  return ms <= now ? 'Due now' : days <= 0 ? 'Later today' : days === 1 ? 'Tomorrow' : `In ${days} days`
}

export function dashboardTitle(hour: number, name?: string) {
  const hello = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
  return name ? `${hello}, ${name}` : hello
}

interface Props {
  topics: Topic[]; week: Activity; reviewsDue: number; onReview: () => void; parts: { done: number; total: number }
  learner: LearnerState
  /** A card's question, from the student's notes, for the topic details. */
  questionOf: (card: number) => string | undefined
}

/** Mastery after each answer (FR15), with the Struggling and Mastered lines of Table 3.8. */
function MasteryChart({ entries }: { entries: LogEntry[] }) {
  const W = 680, H = 150, pad = 8
  const xs = entries.map((_, i) => pad + (entries.length === 1 ? (W - 2 * pad) / 2 : (i / (entries.length - 1)) * (W - 2 * pad)))
  const y = (m: number) => H - pad - m * (H - 2 * pad)
  const line = entries.map((e, i) => `${xs[i].toFixed(1)},${y(e.mastery).toFixed(1)}`).join(' ')
  return (
    <figure className="mastery-chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Mastery after each answer: ${entries.map((e) => pct(e.mastery)).join(', ')}`}>
        <line className="mc-guide" x1={pad} x2={W - pad} y1={y(SUPPORT.masteredAt)} y2={y(SUPPORT.masteredAt)} />
        <line className="mc-guide low" x1={pad} x2={W - pad} y1={y(SUPPORT.strugglingBelow)} y2={y(SUPPORT.strugglingBelow)} />
        <polyline className="mc-line" points={line} />
        {entries.map((e, i) => <circle key={i} className={`mc-dot ${markClass[e.rating]}`} cx={xs[i]} cy={y(e.mastery)} r={entries.length > 40 ? 2.5 : 4.5}><title>{`${when(e.at)} · ${markText[e.rating]} · mastery ${pct(e.mastery)}`}</title></circle>)}
      </svg>
      <figcaption className="muted small">
        <span>{shortDate(entries[0].at)}</span>
        <span>Dashed lines: Mastered from {pct(SUPPORT.masteredAt)}, Struggling below {pct(SUPPORT.strugglingBelow)}</span>
        <span>{shortDate(entries[entries.length - 1].at)}</span>
      </figcaption>
    </figure>
  )
}

/** Topic details (FR15): mastery over time, support level, each card's memory and the student's own marked answers. */
function TopicDetail({ topic, learner, questionOf, onBack, onReview }: { topic: Topic; learner: LearnerState; questionOf: Props['questionOf']; onBack: () => void; onReview: () => void }) {
  const now = Date.now()
  const entries = learner.log.filter((e) => e.topic === topic.name)
  const cards = Object.entries(learner.cards).filter(([, c]) => c.topic === topic.name)
    .map(([id, c]) => ({ id: Number(id), memory: c.memory, last: entries.findLast((e) => e.card === Number(id)) }))
    .sort((a, b) => a.memory.due - b.memory.due)
  const right = entries.filter((e) => e.rating !== 'again').length
  const recent = entries.slice(-10).reverse()
  return (
    <div className="topic-detail">
      <div className="td-head">
        <button className="link-btn" onClick={onBack}>← All topics</button>
        <h3 className="display">{topic.name}</h3>
        <span className={`lvl lvl-${topic.level}`}>{levelText[topic.level]}</span>
      </div>
      {!entries.length ? (
        <p className="muted">No answers yet for this topic. Its mastery starts once you answer its first study card, after finishing a part of the note or in Review.</p>
      ) : (
        <>
          <div className="stats">
            <div className="stat"><small>Mastery</small><strong className="display">{pct(topic.mastery)}</strong></div>
            <div className="stat"><small>Answers</small><strong className="display">{entries.length}</strong></div>
            <div className="stat"><small>Correct or partly right</small><strong className="display">{pct(right / entries.length)}</strong></div>
            <div className="stat" title="Cards come at this tier of the five"><small>Card difficulty</small><strong className="display">Tier {topic.tier}<span className="of"> / 5</span></strong></div>
          </div>
          <p className="section-label">Mastery over time</p>
          <MasteryChart entries={entries} />
          <p className="section-label">Cards <span>· how well each one is remembered</span></p>
          <div className="td-table" role="table" aria-label="Cards in this topic">
            <div className="td-row td-th" role="row">
              <span role="columnheader">Card</span><span role="columnheader">Last answer</span><span role="columnheader" title="Chance of recalling it right now">Recall now</span>
              <span role="columnheader">Next review</span><span role="columnheader" title="Days until recall falls to 90%">Stability</span><span role="columnheader" title="1 (easy) to 10 (hard)">Difficulty</span>
            </div>
            {cards.map((c) => (
              <div key={c.id} className="td-row" role="row">
                <span role="cell" className="td-q">{questionOf(c.id) ?? 'A card no longer in your notes'}</span>
                <span role="cell">{c.last ? <span className={`mark mark-${markClass[c.last.rating]}`}>{markText[c.last.rating]}</span> : '–'}</span>
                <span role="cell">{pct(retrievability(c.memory, now))}</span>
                <span role="cell">{untilText(c.memory.due, now)}</span>
                <span role="cell">{c.memory.stability < 1 ? '< 1 day' : `${Math.round(c.memory.stability)} day${Math.round(c.memory.stability) === 1 ? '' : 's'}`}</span>
                <span role="cell">{c.memory.difficulty.toFixed(1)} / 10</span>
              </div>
            ))}
          </div>
          <p className="section-label">Your recent answers</p>
          <ul className="answer-history">
            {recent.map((e, i) => (
              <li key={`${e.at}-${i}`}>
                <div><span className={`mark mark-${markClass[e.rating]}`}>{markText[e.rating]}</span> <span className="muted small">{when(e.at)} · {e.source === 'popup' ? 'after a part' : 'Review'}{typeof e.score === 'number' ? ` · score ${pct(e.score)}` : ''}</span></div>
                <p className="ah-q">{questionOf(e.card) ?? 'A card no longer in your notes'}</p>
                {e.answer !== undefined && <p className="ah-a"><span className="muted small">You wrote:</span> {e.answer || <i className="muted">nothing (I don’t know)</i>}</p>}
              </li>
            ))}
          </ul>
        </>
      )}
      <div className="panel-actions">
        <button className="btn btn-ghost" onClick={onBack}>Back</button>
        <button className="btn btn-accent" onClick={onReview}>Review due cards</button>
      </div>
    </div>
  )
}

/**
 * Dashboard (Figure 4.6): today at a glance, the student's study so far (O5: focus hours, sessions, parts
 * finished and card accuracy), and every topic's mastery with its support level in words. A topic opens
 * its details (FR15). A topic with no answers yet shows as Not started, not as the model's starting value.
 */
export function Dashboard({ topics, week, reviewsDue, onReview, parts, learner, questionOf }: Props) {
  const [open, setOpen] = useState<string | null>(null)
  const openTopic = topics.find((t) => t.name === open)
  if (openTopic) return <TopicDetail topic={openTopic} learner={learner} questionOf={questionOf} onBack={() => setOpen(null)} onReview={onReview} />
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
        <div className="stat" title="Answers marked correct or partly right, out of every card you've answered"><small>Cards recalled</small>
          <strong className="display">{week.accuracy === null ? '–' : `${Math.round(week.accuracy * 100)}%`}</strong></div>
      </div>
      <p className="section-label">Topics <span>· choose one for its details</span></p>
      {!topics.length && <p className="muted small">Your topics show here once you upload notes under Notes &amp; cards.</p>}
      <ul className="topics">
        {topics.map((t) => {
          const isNew = t.level === 'new'
          const value = isNew ? 0 : t.mastery
          return (
            <li key={t.id} className={`t-${t.level}`}>
              <button className="topic-open" onClick={() => setOpen(t.name)} aria-label={`${t.name}: details`}>{t.name}</button>
              <span className="bar" role="meter" aria-valuenow={Math.round(value * 100)} aria-valuemin={0} aria-valuemax={100} aria-label={`${t.name} mastery`}>
                <span style={{ width: `${value * 100}%` }} />
              </span>
              <span className="small topic-val" title={isNew ? 'No answers yet' : `Card difficulty tier ${t.tier} of 5`}><b>{isNew ? '–' : pct(t.mastery)}</b> <span className={`lvl lvl-${t.level}`}>{levelText[t.level]}</span></span>
            </li>
          )
        })}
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
