import { useCallback, useEffect, useMemo, useState } from 'react'
import { ChromeBackdrop } from './components/ChromeBackdrop'
import { IvyMark, type IvyMood } from './components/IvyMark'
import { ReadingSheet } from './components/ReadingSheet'
import { ResetNotice } from './components/ResetNotice'
import { StudyCardModal } from './components/StudyCardModal'
import { TimerRing, fmt } from './components/TimerRing'
import { ivyQuotes, note } from './data/mock'
import { rateCard, topicState, type SupportLevel } from './data/mockApi'
import { useFocusGuard } from './hooks/useFocusGuard'
import { defaultSettings, usePomodoro, type Phase } from './hooks/usePomodoro'

const themes = { Ivy: '#7fb38f', Ocean: '#6fa8c9', Lavender: '#a99ad6', Amber: '#d9a861', Rose: '#d6909c' } as const
const backgrounds = ['Chrome', 'Sage', 'Ocean', 'Dusk', 'Lavender', 'Graphite'] as const
type Theme = keyof typeof themes
type Background = (typeof backgrounds)[number]
type CardTiming = 'end' | 'now'

// ?fast makes a focus interval 30 s, for demos and screenshots.
const fast = new URLSearchParams(location.search).has('fast')
const settings = fast ? { ...defaultSettings, focusMin: 0.5, shortMin: 0.25, longMin: 0.5 } : defaultSettings

const hints: Record<IvyMood, string> = {
  welcome: 'Open your note when you are ready. I will check in when you finish a part.',
  playful: 'Back again? Let’s give it another go.',
  empathetic: 'This one is tricky. I added hints, and an extra Pomodoro could help.',
  alert: 'Careful, this can’t be undone.',
  celebrate: 'You mastered this topic. I’ll bring harder questions next time.',
  rest: 'Break time. Stretch, sip some water, look away from the screen.',
}

export default function App() {
  const [theme, setTheme] = useState<Theme>('Ivy')
  const [bg, setBg] = useState<Background>('Chrome')
  const [timing, setTiming] = useState<CardTiming>('end')
  const [guardOn, setGuardOn] = useState(true)
  const [menuOpen, setMenuOpen] = useState(false)
  const [reading, setReading] = useState(false)
  const [subIdx, setSubIdx] = useState(0)
  const [finished, setFinished] = useState<Set<number>>(new Set())
  const [pendingCards, setPendingCards] = useState<number | null>(null) // sub-chapter waiting for its pop-up
  const [showCards, setShowCards] = useState<number | null>(null)
  const [lost, setLost] = useState<number | null>(null)
  const [mood, setMood] = useState<IvyMood>('welcome')
  const [quote, setQuote] = useState(0)
  const [mastery, setMastery] = useState(topicState().mastery)
  const [level, setLevel] = useState<SupportLevel>('progressing')

  const onPhaseEnd = useCallback((p: Phase) => {
    setMood(p === 'focus' ? 'rest' : 'welcome')
  }, [])
  const timer = usePomodoro(settings, onPhaseEnd)

  // Default card timing: wait for the end of the focus interval (survey result, FR6).
  useEffect(() => {
    if (pendingCards !== null && (timing === 'now' || timer.phase !== 'focus' || !timer.running)) {
      setShowCards(pendingCards)
      setPendingCards(null)
    }
  }, [pendingCards, timing, timer.phase, timer.running])

  const guardActive = guardOn && timer.running && timer.phase === 'focus'
  const onLeave = useCallback(() => {
    setLost(timer.total - timer.remaining)
    timer.reset()
    setMood('playful')
  }, [timer])
  useFocusGuard(guardActive, onLeave)

  const sub = note.subChapters[subIdx]
  const finish = () => {
    setFinished(new Set(finished).add(sub.id))
    setMood('welcome')
    if (sub.cards.length) setPendingCards(sub.id)
  }

  const cardSub = useMemo(() => note.subChapters.find((s) => s.id === showCards), [showCards])
  const progressPct = Math.round(mastery * 100)

  return (
    <div className={`app bg-${bg.toLowerCase()}`} style={{ ['--accent' as string]: themes[theme] }}>
      {bg === 'Chrome' && <ChromeBackdrop />}
      {/* Zone 1: menu */}
      <div className="zone z-tl">
        <button className="glass icon-btn" aria-label="Menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>
          <span className="burger" />
        </button>
        <span className="brand display"><IvyMark mood={mood} size={22} /> DearIvy</span>
      </div>

      {/* Zone 2: Ivy quote */}
      <div className="zone z-tr glass quote">
        <span className="display">“{ivyQuotes[quote]}”</span>
        <button className="link-btn" onClick={() => setQuote((quote + 1) % ivyQuotes.length)} aria-label="Next quote">↻</button>
      </div>

      {/* Zone 3: centre workspace */}
      <main className="centre">
        {menuOpen ? (
          <section className="glass panel">
            <h2 className="display">Settings</h2>
            <div className="setting">
              <label>Theme colour</label>
              <div className="swatches">
                {(Object.keys(themes) as Theme[]).map((t) => (
                  <button key={t} className={`swatch ${t === theme ? 'on' : ''}`} style={{ background: themes[t] }}
                    aria-label={t} aria-pressed={t === theme} onClick={() => setTheme(t)} />
                ))}
              </div>
            </div>
            <div className="setting">
              <label>Background</label>
              <div className="chips">
                {backgrounds.map((b) => (
                  <button key={b} className={`chip ${b === bg ? 'on' : ''}`} onClick={() => setBg(b)}>{b}</button>
                ))}
              </div>
            </div>
            <div className="setting">
              <label>Study card timing</label>
              <div className="chips">
                <button className={`chip ${timing === 'end' ? 'on' : ''}`} onClick={() => setTiming('end')}>End of focus interval</button>
                <button className={`chip ${timing === 'now' ? 'on' : ''}`} onClick={() => setTiming('now')}>Right away</button>
              </div>
            </div>
            <div className="setting">
              <label>Focus guard</label>
              <div className="chips">
                <button className={`chip ${guardOn ? 'on' : ''}`} onClick={() => setGuardOn(!guardOn)}>{guardOn ? 'On' : 'Off'}</button>
              </div>
            </div>
            <button className="btn btn-accent" onClick={() => setMenuOpen(false)}>Done</button>
          </section>
        ) : reading ? (
          <div className="reading">
            <div className="mini-timer glass">
              <span>{timer.phase === 'focus' ? 'Focus' : 'Break'}</span>
              <strong className="display">{fmt(timer.remaining)}</strong>
              <button className="link-btn" onClick={timer.running ? timer.pause : timer.start}>{timer.running ? 'Pause' : 'Start'}</button>
            </div>
            <ReadingSheet note={note} sub={sub} finished={finished.has(sub.id)} onFinish={finish}
              onClose={() => setReading(false)}
              nextTitle={note.subChapters[subIdx + 1]?.title}
              onNext={() => setSubIdx(subIdx + 1)} />
          </div>
        ) : (
          <div className="focus">
            <TimerRing remaining={timer.remaining} progress={timer.progress} phase={timer.phase} />
            <p className="studying">Studying <strong>{sub.title}</strong> · {note.title}</p>
            <div className="controls">
              <button className="btn btn-accent" onClick={timer.running ? timer.pause : timer.start}>
                {timer.running ? 'Pause' : 'Start'}
              </button>
              <button className="btn btn-ghost" onClick={timer.reset}>Reset</button>
              <button className="btn btn-ghost" onClick={() => setReading(true)}>Open note</button>
            </div>
            <p className="guard">{guardOn ? '● Focus guard is on: leaving this page resets the interval' : 'Focus guard is off'}</p>
            <p className="muted small">{timer.completed} Pomodoro{timer.completed === 1 ? '' : 's'} completed today</p>
          </div>
        )}
      </main>

      {/* Zone 7: Ivy hint above the dock */}
      <div className="ivy-hint"><IvyMark mood={mood} size={18} /> {pendingCards !== null ? 'Nice work. Your study cards will pop up when this focus interval ends.' : hints[mood]}</div>

      {/* Zone 4: music */}
      <div className="zone z-bl glass music">
        <span className="music-dot" /> <span>Focus sounds · Off</span>
      </div>

      {/* Zone 5: dock */}
      <nav className="zone z-bc glass dock" aria-label="Study modes">
        {['Focus', 'Lecture', 'Review', 'Ambient'].map((m) => (
          <button key={m} className={`dock-item ${m === 'Focus' ? 'on' : ''}`} aria-current={m === 'Focus' ? 'page' : undefined}
            disabled={m !== 'Focus'} title={m === 'Focus' ? undefined : 'Coming in a later sprint'}>{m}</button>
        ))}
      </nav>

      {/* Zone 6: mastery ring */}
      <div className="zone z-br glass mastery" title="Topic mastery (BKT)">
        <svg width="44" height="44" viewBox="0 0 44 44" aria-hidden="true">
          <circle cx="22" cy="22" r="18" className="ring-track" />
          <circle cx="22" cy="22" r="18" className="ring-fill" strokeDasharray={113} strokeDashoffset={113 * (1 - mastery)} transform="rotate(-90 22 22)" />
        </svg>
        <div>
          <strong>{progressPct}%</strong>
          <small>{note.topic} · {level[0].toUpperCase() + level.slice(1)}</small>
        </div>
      </div>

      {cardSub && (
        <StudyCardModal title={cardSub.title} cards={cardSub.cards} struggling={level === 'struggling'}
          onRate={(_c, r) => {
            const res = rateCard(r)
            setMastery(res.mastery)
            setLevel(res.level)
            setMood(res.level === 'struggling' ? 'empathetic' : res.level === 'mastered' ? 'celebrate' : 'welcome')
          }}
          onDone={() => setShowCards(null)} />
      )}
      {lost !== null && (
        <ResetNotice lostSeconds={lost} onRestart={() => { setLost(null); setMood('welcome'); timer.start() }} />
      )}
    </div>
  )
}
