import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AuthScreen } from './components/AuthScreen'
import { currentUser, updateUser, type User } from './data/authApi'
import { finishSpotifyLink, isSpotifyReturn } from './lib/spotifyAuth'
import { useSpotifyFull } from './lib/spotifyPlayer'
import { BackdropOverlay, ChromeBackdrop, CustomBackdrop } from './components/ChromeBackdrop'
import { Splash } from './components/Splash'
import { CornerStat } from './components/CornerStat'
import { Dock } from './components/Dock'
import { IvyMark, type IvyMood } from './components/IvyMark'
import { Menu } from './components/Menu'
import { MusicPlayer } from './components/MusicPlayer'
import { Panel } from './components/Panel'
import { ResetNotice } from './components/ResetNotice'
import { StudyCardModal } from './components/StudyCardModal'
import { note, type Rating } from './data/mock'
import { rateCard, resetTopic, topicState, type SupportLevel } from './data/mockApi'
import { QuoteCard } from './components/QuoteCard'
import { applyFont } from './fonts'
import { useQuietMode } from './hooks/useQuietMode'
import { lecture, notes, reviewQueue, topics as sampleTopics, week } from './data/sample'
import { useFocusGuard } from './hooks/useFocusGuard'
import { useInstallPrompt } from './hooks/useInstallPrompt'
import { defaultSettings, usePomodoro, type Phase } from './hooks/usePomodoro'
import { FocusMode } from './modes/FocusMode'
import { IvyMode } from './modes/IvyMode'
import { LectureMode } from './modes/LectureMode'
import { ReviewMode } from './modes/ReviewMode'
import { Account } from './pages/Account'
import { Dashboard, dashboardTitle } from './pages/Dashboard'
import { NotesCards } from './pages/NotesCards'
import { PhoneFocus } from './pages/PhoneFocus'
import { Reports } from './pages/Reports'
import { Settings } from './pages/Settings'
import { animatedBgs, defaultPrefs, loadPrefs, savePrefs, themes, type Mode, type Page, type Prefs, type Variant } from './prefs'

// ?fast makes a focus interval 30 s, for demos and screenshots.
const params = new URLSearchParams(location.search)
const fast = params.has('fast')
// ?mode=ambient still works for older links: Ambient mode is now Ivy mode.
const startMode = (params.get('mode') === 'ambient' ? 'ivy' : params.get('mode') as Mode | null) ?? 'focus'
// Coming back from Spotify's consent page lands on Account, without the splash.
const spotifyReturn = isSpotifyReturn()
const startPage = spotifyReturn ? 'account' : params.get('page') as Page | null
const noSplash = params.has('nosplash') || spotifyReturn
// Demo shortcuts skip the welcome screen so screenshots open straight on the screen asked for.
const demoLink = ['page', 'mode', 'nosplash', 'fast'].some((k) => params.has(k))
const GUEST = 'dearivy.guest'

const moodHints: Partial<Record<IvyMood, string>> = {
  playful: 'back again? Let’s give it another go.',
  empathetic: 'this one is tricky. I added hints, and an extra Pomodoro could help.',
  alert: 'careful, this can’t be undone.',
  celebrate: 'you mastered this topic. I’ll bring harder questions next time.',
  rest: 'break time. Stretch, sip some water, look away from the screen.',
}

const pageTitles: Record<Page, string> = {
  dashboard: 'Dashboard', notes: 'Notes & cards', reports: 'This week', phone: 'Phone focus mode', settings: 'Settings', account: 'Account',
}

const levelText = (l: SupportLevel) => l[0].toUpperCase() + l.slice(1)

export default function App() {
  const [prefs, setPrefsState] = useState<Prefs>(loadPrefs)
  const setPrefs = useCallback((p: Partial<Prefs>) => setPrefsState((s) => ({ ...s, ...p })), [])
  const [saveError, setSaveError] = useState(false)
  const installer = useInstallPrompt()
  useEffect(() => setSaveError(!savePrefs(prefs)), [prefs])
  useEffect(() => applyFont(prefs.font), [prefs.font])
  const [splash, setSplash] = useState(() => prefs.splash && !noSplash)
  const [entered, setEntered] = useState(false)
  const endSplash = useCallback(() => { setSplash(false); setEntered(true) }, [])

  // Animated backgrounds lean a little away from the pointer, eased by CSS.
  const appRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let raf = 0
    const move = (e: PointerEvent) => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        const el = appRef.current
        if (!el) return
        el.style.setProperty('--mx', (e.clientX / window.innerWidth - 0.5).toFixed(3))
        el.style.setProperty('--my', (e.clientY / window.innerHeight - 0.5).toFixed(3))
      })
    }
    window.addEventListener('pointermove', move)
    return () => { window.removeEventListener('pointermove', move); cancelAnimationFrame(raf) }
  }, [])
  const [mode, setMode] = useState<Mode>(startMode)
  const [menuOpen, setMenuOpen] = useState(false)
  const [page, setPage] = useState<Page | null>(startPage)
  const [user, setUserState] = useState<User | null>(currentUser)
  const [guest, setGuest] = useState(() => demoLink || localStorage.getItem(GUEST) === '1')
  const [spotifyNotice, setSpotifyNotice] = useState<string | null>(null)
  const setUser = useCallback((u: User | null) => {
    setUserState(u)
    if (u) { setGuest(false); localStorage.removeItem(GUEST) } else setPage(null) // logging out goes back to the welcome screen
  }, [])
  const spotifyFull = useSpotifyFull(user?.spotify ?? null, useCallback((l) => {
    const id = currentUser()?.id
    if (id) setUserState(updateUser(id, { spotify: l }))
  }, []))
  const lookAround = () => { setGuest(true); localStorage.setItem(GUEST, '1') }
  useEffect(() => {
    if (!spotifyReturn) return
    finishSpotifyLink()
      .then(({ userId, link }) => { const u = updateUser(userId, { spotify: link }); if (currentUser()?.id === u.id) setUserState(u) })
      .catch((e: Error) => setSpotifyNotice(e.message))
  }, [])
  const [reading, setReading] = useState(false)
  const [subIdx, setSubIdx] = useState(0)
  const [finished, setFinished] = useState<Set<number>>(new Set())
  const [pendingCards, setPendingCards] = useState<number | null>(null) // sub-chapter waiting for its pop-up
  const [showCards, setShowCards] = useState<number | null>(null)
  const [lost, setLost] = useState<number | null>(null)
  const [mood, setMood] = useState<IvyMood>('welcome')
  const [alert, setAlert] = useState(false)
  const [mastery, setMastery] = useState(topicState().mastery)
  const [level, setLevel] = useState<SupportLevel>('progressing')
  const [slide, setSlide] = useState(1)
  const [reviewed, setReviewed] = useState(Number(params.get('reviewed') ?? 0))
  const [revealed, setRevealed] = useState(false)
  const [ratings, setRatings] = useState<Record<Rating, number>>({ again: 0, hard: 0, good: 0, easy: 0 })
  const [focusedMin, setFocusedMin] = useState(0)

  const settings = useMemo(() => fast
    ? { ...defaultSettings, focusMin: 0.5, shortMin: 0.25, longMin: 0.5 }
    : { ...defaultSettings, focusMin: prefs.focusMin }, [prefs.focusMin])
  const onPhaseEnd = useCallback((p: Phase) => {
    if (p === 'focus') setFocusedMin((m) => m + settings.focusMin)
    setMood(p === 'focus' ? 'rest' : 'welcome')
  }, [settings.focusMin])
  const timer = usePomodoro(settings, onPhaseEnd)

  // A new focus length applies straight away when the timer is idle.
  useEffect(() => {
    if (!timer.running) timer.reset()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings])

  // Card timing (FR6): after the focus interval by default, right away, or at the end of the session.
  useEffect(() => {
    if (pendingCards === null) return
    const ready = prefs.cardTiming === 'now'
      || (prefs.cardTiming === 'after' && (timer.phase !== 'focus' || !timer.running))
      || (prefs.cardTiming === 'session' && (timer.phase === 'long' || !timer.running))
    if (ready) {
      setShowCards(pendingCards)
      setPendingCards(null)
    }
  }, [pendingCards, prefs.cardTiming, timer.phase, timer.running])

  // The guard is off in Ivy mode, the relaxed one (Section 4.2.3).
  const guardActive = prefs.guardOn && mode !== 'ivy' && timer.running && timer.phase === 'focus'
  const onLeave = useCallback(() => {
    setLost(timer.total - timer.remaining)
    timer.reset()
    setMood('playful')
  }, [timer])
  useFocusGuard(guardActive, onLeave)
  // Quiet mode: the computer's notification pop-ups stay muted while a focus interval runs.
  const quiet = useQuietMode(prefs.muteNotifs && timer.running && timer.phase === 'focus' && mode !== 'ivy')

  const sub = note.subChapters[subIdx]
  const finish = () => {
    setFinished(new Set(finished).add(sub.id))
    setMood('welcome')
    if (sub.cards.length) setPendingCards(sub.id)
  }
  const nextUnread = note.subChapters.findIndex((s) => !finished.has(s.id))
  const cardSub = useMemo(() => note.subChapters.find((s) => s.id === showCards), [showCards])

  const goMode = (m: Mode) => {
    setMode(m)
    setPage(null)
    setMenuOpen(false)
    if (m !== 'focus' && mood === 'rest') setMood('welcome')
  }
  const openPage = (p: Page) => { setPage(p); setMenuOpen(false) }
  const closeMenuCb = useCallback(() => setMenuOpen(false), [])

  const topics = sampleTopics.map((t) => (t.name === note.topic ? { ...t, mastery, level } : t))
  const effMood: IvyMood = alert ? 'alert' : mood

  // Zone 7: Ivy's one-line hint, worded for the mode and her current state (Table 4.3).
  let hint: string | null = null
  if (mode === 'ivy') hint = null
  else if (alert) hint = moodHints.alert!
  else if (mode === 'focus' && pendingCards !== null) hint = 'nice work. Your study cards will pop up when this focus interval ends.'
  else if (mode === 'focus' && moodHints[mood]) hint = moodHints[mood]!
  else if (mode === 'focus') hint = reading ? 'mark the part as finished when you’re done, and I’ll check in.' : 'one sub-chapter at a time. I’ll hold your cards until the break.'
  else if (mode === 'lecture') hint = 'highlight anything that looks unfamiliar.'
  else if (mode === 'review') hint = reviewed >= reviewQueue.length ? 'that’s everything for today. Well done.' : revealed ? 'be honest. Again just means you’ll see it sooner.' : 'try to recall before you peek.'

  // Zone 6 follows the mode.
  const weekMin = week.focusMinutes.reduce((a, b) => a + b, 0) + focusedMin
  const stat = mode === 'lecture'
    ? { value: (lecture.start + slide) / lecture.total, title: lecture.title, sub: `Slides covered · ${lecture.start + slide} of ${lecture.total}` }
    : mode === 'review'
      ? { value: Math.min(1, reviewed / reviewQueue.length), title: 'Today’s reviews', sub: `${Math.min(reviewed, reviewQueue.length)} of ${reviewQueue.length} done` }
      : mode === 'ivy'
        ? { value: Math.min(1, weekMin / 600), title: 'This week', sub: `${Math.floor(weekMin / 60)} h ${weekMin % 60} m focused`, hint: 'Weekly goal: 10 hours' }
        : { value: mastery, title: note.topic, sub: `Topic mastery · ${levelText(level)}`, hint: 'Topic mastery (BKT)' }

  const theme = themes[prefs.theme]
  // The student picks which modes get their background and appearance; the rest stay plain and calm.
  const styled = prefs.styleModes.includes(mode)
  const light = mode === 'lecture' && !page && !styled
  const look = styled ? prefs : defaultPrefs
  const bgClass = light ? 'bg-light' : styled ? `bg-${prefs.bg.toLowerCase()}` : 'bg-plain'

  return (
    <div ref={appRef} className={`app mode-${mode} ${bgClass} ${light ? 'light' : ''} ${look.glass === 'Solid' ? 'solid' : ''} glass-${look.glass.toLowerCase()} motion-${look.motion.toLowerCase()} corners-${prefs.corners.toLowerCase()} glow-${look.glow.toLowerCase()} ring-${prefs.ring.toLowerCase()} ${look.accentShift ? 'accent-shift' : ''} ${entered ? 'entered' : ''}`}
      style={{ ['--accent' as string]: light ? theme.deep : theme.light, ['--base-accent' as string]: light ? theme.deep : theme.light, ['--accent-deep' as string]: theme.deep }}>
      {styled && animatedBgs.includes(prefs.bg) && <ChromeBackdrop variant={prefs.bg.toLowerCase() as Variant} />}
      {styled && <BackdropOverlay kind={prefs.overlay} />}
      {styled && prefs.bg === 'Custom' && prefs.customBg && <CustomBackdrop src={prefs.customBg} dim={prefs.bgDim} blur={prefs.bgBlur} />}

      {/* Zone 1: menu and brand */}
      <div className="zone z-tl">
        <button className="glass icon-btn" data-menu-toggle aria-label="Menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>
          <span className="burger" />
        </button>
        <span className="brand display"><IvyMark mood={effMood} size={22} /> DearIvy</span>
        {menuOpen && <Menu page={page} onPick={openPage} onClose={closeMenuCb}
          notes={{ notes: `${notes.length} notes`, phone: 'Pair', reports: 'Weekly', account: user ? user.name.split(/\s+/)[0] : 'Log in' }}
          onInstall={installer.canInstall ? () => { setMenuOpen(false); void installer.install() } : undefined} />}
      </div>

      {/* Zone 2: Ivy's motivation quote */}
      <QuoteCard compact={!!page || mode === 'lecture' || mode === 'ivy'} />

      {/* Zone 3: the centre holds only the current task */}
      <main className={`centre ${page ? 'has-panel' : ''}`}>
        {page ? (
          <Panel key={page} title={page === 'dashboard' ? dashboardTitle(new Date().getHours(), user?.name) : pageTitles[page]} onClose={() => { setPage(null); setAlert(false) }} wide={page === 'settings' || page === 'phone'}>
            {page === 'dashboard' && <Dashboard topics={topics} focusMin={focusedMin} reviewsDue={reviewQueue.length - reviewed} onReview={() => goMode('review')} />}
            {page === 'notes' && <NotesCards onOpenNote={() => { goMode('focus'); setReading(true) }} />}
            {page === 'reports' && <Reports extraRatings={ratings} />}
            {page === 'phone' && <PhoneFocus site={prefs.phoneSite} remaining={timer.remaining} running={timer.running} onBreak={timer.phase !== 'focus'} label={timer.phase === 'focus' ? `Focus ${(timer.completed % settings.longEvery) + 1} of ${settings.longEvery}` : 'Break'} />}
            {page === 'settings' && <Settings prefs={prefs} set={setPrefs} saveError={saveError} quiet={quiet} />}
            {page === 'account' && <Account user={user} setUser={setUser} onAlert={setAlert} spotifyNotice={spotifyNotice}
              onReset={() => { const r = resetTopic(); setMastery(r.mastery); setLevel(r.level); setMood('welcome') }}
              spotifyUrl={prefs.spotifyUrl} onPlaySpotify={(spotifyUrl) => { spotifyFull.activate(); setPrefs({ spotifyUrl }) }} spotifyFull={spotifyFull}
              exportExtra={() => ({ settings: { ...prefs, customBg: prefs.customBg ? 'a picture kept on this device' : null }, topics, cardRatings: ratings, focusMinutesThisVisit: focusedMin })} />}
          </Panel>
        ) : mode === 'focus' ? (
          <FocusMode clock={prefs.clock} timer={timer} longEvery={settings.longEvery} guardOn={prefs.guardOn} muted={quiet === 'on'} reading={reading} setReading={setReading}
            subIdx={subIdx} setSubIdx={setSubIdx} finished={finished} onFinish={finish} />
        ) : mode === 'lecture' ? (
          <LectureMode slide={slide} setSlide={setSlide} />
        ) : mode === 'review' ? (
          <ReviewMode queue={reviewQueue} done={reviewed} onRevealChange={setRevealed} onBack={() => goMode('focus')}
            onRate={(_c, r) => {
              setRatings((x) => ({ ...x, [r]: x[r] + 1 }))
              setReviewed((n) => n + 1)
              setMood(reviewed + 1 >= reviewQueue.length ? 'celebrate' : 'welcome')
            }} />
        ) : (
          <IvyMode name={user?.name} reviewsDue={reviewQueue.length - reviewed} topics={topics} focusMin={weekMin}
            nextPart={note.subChapters[nextUnread === -1 ? 0 : nextUnread].title}
            onAction={(a) => {
              if (a === 'read') { setSubIdx(nextUnread === -1 ? 0 : nextUnread); setReading(true); goMode('focus') }
              else if (a === 'focus') { setReading(false); goMode('focus'); if (!timer.running) timer.start() }
              else goMode(a)
            }} />
        )}
      </main>

      {/* Zone 7: Ivy hint above the dock */}
      {hint && !page && (
        <div key={hint} className="ivy-hint glass" role="status"><IvyMark mood={effMood} size={16} /> <span><b>Ivy</b> · {hint[0].toUpperCase() + hint.slice(1)}</span></div>
      )}

      {/* Zone 4: music */}
      <MusicPlayer onBreak={timer.running && timer.phase !== 'focus'} musicInBreaks={prefs.musicInBreaks} spotifyUrl={prefs.spotifyUrl} full={spotifyFull} />

      {/* Zone 5: dock */}
      <Dock mode={page ? ('' as Mode) : mode} onChange={goMode} />

      {/* Zone 6: progress ring */}
      <CornerStat {...stat} />

      {cardSub && (
        <StudyCardModal title={cardSub.title} cards={cardSub.cards} struggling={level === 'struggling'}
          onRate={(_c, r) => {
            const res = rateCard(r)
            setRatings((x) => ({ ...x, [r]: x[r] + 1 }))
            setMastery(res.mastery)
            setLevel(res.level)
            setMood(res.level === 'struggling' ? 'empathetic' : res.level === 'mastered' ? 'celebrate' : 'welcome')
          }}
          onDone={() => setShowCards(null)} />
      )}
      {!splash && !user && !guest && <AuthScreen onDone={setUser} onGuest={lookAround} />}
      {splash && <Splash onDone={endSplash} />}
      {lost !== null && (
        <ResetNotice lostSeconds={lost} onRestart={() => { setLost(null); setMood('welcome'); timer.start() }}
          onEnd={() => { setLost(null); setMood('welcome') }} />
      )}
    </div>
  )
}
