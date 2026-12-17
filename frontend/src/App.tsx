import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AuthScreen } from './components/AuthScreen'
import { currentUser, onSessionEnded, refreshMe, updateUser, type User } from './data/authApi'
import { finishSpotifyLink, isSpotifyReturn } from './lib/spotifyAuth'
import { useSpotifyFull } from './lib/spotifyPlayer'
import { useLoopPacing, usePowerLevel } from './lib/power'
import { BackdropOverlay, ChromeBackdrop, CustomBackdrop } from './components/ChromeBackdrop'
import { Splash } from './components/Splash'
import { CornerStat } from './components/CornerStat'
import { StreakStat } from './components/StreakStat'
import { Dock } from './components/Dock'
import { IvyMark, type IvyMood } from './components/IvyMark'
import { Menu } from './components/Menu'
import { Lock } from './components/Icons'
import { UploadPrompt } from './components/UploadPrompt'
import { MusicPlayer } from './components/MusicPlayer'
import { Panel } from './components/Panel'
import { ResetNotice } from './components/ResetNotice'
import { StudyCardModal } from './components/StudyCardModal'
import { noNote, type Note } from './data/mock'
import { setNotePassages, setQuizCards } from './data/chatApi'
import { clearReads, markRead, setLibraryOwner, toNote, toReview, topicName, useLibrary, type Material } from './data/library'
import { selectCards, type SupportLevel } from './learning/engines'
import {
  activity, addReading, intervalLabels, learnerNow, logCycle, logFocus, readingOf, logInterrupted, markShown, noteSupport, rate, resetTopics, reviewQueue as dueQueue, setLearnerOwner, studyStreak, topicOf, useLearner, wasShown,
} from './learning/learner'
import { syncLearner } from './learning/learnerSync'
import { QuoteCard } from './components/QuoteCard'
import { applyFont } from './fonts'
import { useQuietMode } from './hooks/useQuietMode'
import type { ReviewCard, Topic } from './data/sample'
import { useFocusGuard } from './hooks/useFocusGuard'
import { laptopGuardActive, needsPhone, phoneFree as isPhoneFree } from './hooks/guardRules'
import { usePresence } from './hooks/usePresence'
import { useReviewReminder } from './hooks/useReviewReminder'
import { useStudyReminders } from './hooks/useStudyReminders'
import { loadTasks, saveTasks, type Task } from './data/checklist'
import { askToNotify, chime, notify, ring, unlockAudio } from './lib/alerts'
import { useInstallPrompt } from './hooks/useInstallPrompt'
import { defaultSettings, usePomodoro, type Phase } from './hooks/usePomodoro'
import { FocusMode } from './modes/FocusMode'
import { IvyMode } from './modes/IvyMode'
import { deckFrom, LectureMode } from './modes/LectureMode'
import { ReviewMode } from './modes/ReviewMode'
import { Account } from './pages/Account'
import { Dashboard, dashboardTitle } from './pages/Dashboard'
import { Checklist } from './pages/Checklist'
import { FocusChecklist } from './components/FocusChecklist'
import { NotesCards } from './pages/NotesCards'
import { PhoneFocus } from './pages/PhoneFocus'
import { AWAY_UNPAIR_MS, HEARTBEAT_MS, PHONE_SILENT_MS, listenLink, newChannel, sendGone, sendLeft, sendPong, sendRemember, sendEnded, sendState, sendUnpaired, type LinkState } from './phone/link'
import { CODE_LIFE_MS, encodePair, pairPayload } from './phone/pairing'
import { addRemembered, forgetRemembered, listenHome, loadRemembered, newKey, post as postHome } from './phone/remember'
import { Reports } from './pages/Reports'
import { Settings } from './pages/Settings'
import { animatedBgs, defaultPrefs, loadPrefs, savePrefs, themes, type Mode, type Page, type Prefs, type Variant } from './prefs'

/** The phone channel of this tab, kept so a reload can tell the phone (see the phone link below). */
const PHONE_CHANNEL_KEY = 'dearivy.phoneChannel'
// Longer than the relay's catch-up for a new listener (CATCH_UP_MS in functions/lib/relay.ts) plus its first poll.
const KNOCK_REPLAY_MS = 6000

// ?fast makes a focus interval 30 s, for demos and screenshots.
const params = new URLSearchParams(location.search)
const fast = params.has('fast')
// ?mode=ambient still works for older links: Ambient mode is now Ivy mode.
// ?open=review comes from a review reminder; unlike ?mode it doesn't skip the welcome screen.
const startMode = (params.get('mode') === 'ambient' ? 'ivy' : params.get('mode') as Mode | null) ?? (params.get('open') === 'review' ? 'review' : 'focus')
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
  dashboard: 'Dashboard', checklist: 'Study checklist', notes: 'Notes & cards', reports: 'This week', phone: 'Phone focus mode', settings: 'Settings', account: 'Account',
}

/** Words in a part, a picture counting as a short paragraph, for its estimated reading time. */
const partWords = (s: Note['subChapters'][number]) => (s.blocks ?? s.paragraphs.map((text) => ({ text, image: undefined })))
  .reduce((n, b) => n + (b.image ? 40 : b.text.split(/\s+/).filter(Boolean).length), 0)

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
  // The profile may have changed on another device, and the session may have ended there (a new password ends the others).
  useEffect(() => {
    void refreshMe().then((u) => { if (u) setUserState(u) })
    return onSessionEnded(() => setUser(null))
  }, [setUser])
  const lookAround = () => { setGuest(true); localStorage.setItem(GUEST, '1') }
  useEffect(() => {
    if (!spotifyReturn) return
    finishSpotifyLink()
      .then(({ userId, link }) => { const u = updateUser(userId, { spotify: link }); if (currentUser()?.id === u.id) setUserState(u) })
      .catch((e: Error) => setSpotifyNotice(e.message))
  }, [])
  // The student's own files (uploads and Google Classroom imports), kept per account on this device.
  const library = useLibrary()
  useEffect(() => { void setLibraryOwner(user?.id ?? 'guest') }, [user?.id])
  // Each student's learner model (mastery, tiers, card schedules) is kept apart, like their notes.
  // Both are also kept with the account online, so they are the same on every device.
  setLearnerOwner(user?.id ?? 'guest')
  const learner = useLearner()
  useEffect(() => { void syncLearner() }, [user?.id])
  useEffect(() => {
    // Ivy's chat searches the files a few sentences at a time, so answers stay short and point to the right part.
    setNotePassages(library.filter((m) => m.status === 'ready').flatMap((m) => m.sections.flatMap((s) => s.paragraphs.flatMap((p) => {
      const out: string[] = []
      for (const sen of p.match(/[^.!?]+[.!?]+(?=\s|$)|[^.!?]+$/g) ?? [p]) {
        if (out.length && out[out.length - 1].split(' ').length + sen.split(' ').length < 60) out[out.length - 1] += ` ${sen.trim()}`
        else out.push(sen.trim())
      }
      return out.filter((t) => t.split(' ').length > 3).map((text) => ({ text, source: `${m.title} · ${s.title}` }))
    }))))
  }, [library])
  // The note open in Focus mode: the one the student picked, otherwise their newest. Parts read are kept
  // with the note, so they show on every device the student logs in on.
  const readyNotes = useMemo(() => library.filter((m) => m.status === 'ready' && m.sections.length), [library])
  const [activeNum, setActiveNum] = useState<number | null>(null)
  const activeMat = readyNotes.find((m) => m.num === activeNum) ?? readyNotes[readyNotes.length - 1]
  const activeNote = useMemo(() => (activeMat ? toNote(activeMat) : noNote), [activeMat])
  const finished = useMemo(() => new Set((activeMat?.read ?? []).map((i) => activeNote.id * 100 + i)), [activeMat, activeNote.id])
  const decks = useMemo(() => library.filter((m) => m.status === 'ready').map(deckFrom).filter((d) => d.slides.length), [library])
  const [deckId, setDeckId] = useState('')
  const deck = decks.find((d) => d.id === deckId) ?? decks[decks.length - 1]
  // Every card the student can meet: the ones drafted from their own files.
  const catalog = useMemo<ReviewCard[]>(() => toReview(library), [library])
  useEffect(() => setQuizCards(catalog), [catalog])
  // Today's queue (Section 4.8.6), worked out live for the counts and fixed when a review session starts.
  const dueNow = useMemo(() => dueQueue(learner, catalog, undefined, prefs.dailyReviews), [learner, catalog, prefs.dailyReviews])
  const [queue, setQueue] = useState<ReviewCard[]>([])
  const [reading, setReading] = useState(false)
  const [subIdx, setSubIdx] = useState(0)
  const [pendingCards, setPendingCards] = useState<number | null>(null) // sub-chapter waiting for its pop-up
  const [showCards, setShowCards] = useState<number | null>(null)
  const [lost, setLost] = useState<number | null>(null)
  const [lostOnPhone, setLostOnPhone] = useState(false)
  const [mood, setMood] = useState<IvyMood>('welcome')
  const [alert, setAlert] = useState(false)
  const [popup, setPopup] = useState<{ sub: number; title: string; topic: string; cards: Note['subChapters'][number]['cards'] } | null>(null)
  const [slide, setSlide] = useState(0)
  const [reviewed, setReviewed] = useState(Number(params.get('reviewed') ?? 0))
  const [revealed, setRevealed] = useState(false)
  // This week's focus time, streak and cards, worked out from the learner model, so they follow the account.
  const week = useMemo(() => activity(learner), [learner])

  const settings = useMemo(() => fast
    ? { ...defaultSettings, focusMin: 0.5, shortMin: 0.25, longMin: 0.5 }
    : { focusMin: prefs.focusMin, shortMin: prefs.shortMin, longMin: prefs.longMin, longEvery: prefs.longEvery }, [prefs.focusMin, prefs.shortMin, prefs.longMin, prefs.longEvery])
  // Break reminders (C6): a notification when a break starts and ends if DearIvy isn't on screen.
  // The alarm rings its ringtone when a break starts and when a break (or, after the long break, the session) ends.
  const alertsRef = useRef({ breakAlerts: prefs.breakAlerts, alarm: prefs.alarm })
  alertsRef.current = { breakAlerts: prefs.breakAlerts, alarm: prefs.alarm }
  useEffect(() => {
    // Browsers only allow sound after a click, so the first click wakes it up for the alarm and chimes.
    window.addEventListener('pointerdown', unlockAudio, { once: true })
    return () => window.removeEventListener('pointerdown', unlockAudio)
  }, [])
  // Reading time (NOTE_PROGRESS, Section 4.6.2): counted while a part is open on screen, and saved about once a minute.
  // intervalRead holds what was read during the current focus interval, which a reset takes back.
  const pendingRead = useRef<Record<number, number>>({})
  const intervalRead = useRef<Record<number, number>>({})
  const intervalNote = useRef<number | null>(null)
  const flushReading = useCallback(() => {
    const p = pendingRead.current
    pendingRead.current = {}
    addReading(p)
  }, [])
  // A finished focus interval counts for the part read most during it (Section 4.6.2: POMODORO_LOG linked to the sub-chapter).
  // Study streak: a focus interval that leads to the long break finishes a full focus cycle, which is logged and makes the
  // streak's ivy jiggle. The streak counts days in a row with at least one full cycle.
  // Every finished focus interval also has ivy grow over the timer for a few seconds.
  const [streakBump, setStreakBump] = useState(0)
  const [grow, setGrow] = useState<number | null>(null)
  const growTimer = useRef(0)
  const onPhaseEnd = useCallback((p: Phase, next: Phase) => {
    if (p === 'focus') {
      if (next === 'long') { logCycle(); setStreakBump((n) => n + 1) }
      const at = Date.now()
      setGrow(at)
      window.clearTimeout(growTimer.current)
      growTimer.current = window.setTimeout(() => setGrow(null), 7500)
      const top = Object.entries(intervalRead.current).sort((a, b) => b[1] - a[1])[0]
      flushReading()
      logFocus(settings.focusMin, Date.now(), top && intervalNote.current !== null ? { note: intervalNote.current, part: Number(top[0]) } : undefined)
      intervalRead.current = {}
      intervalNote.current = null
    }
    setMood(p === 'focus' ? 'rest' : 'welcome')
    ring(alertsRef.current.alarm)
    if (alertsRef.current.breakAlerts && document.visibilityState !== 'visible') {
      notify(p === 'focus' ? 'Focus done. Time for a break: stand up, stretch and look away from the screen.'
        : p === 'long' ? 'Session complete. Well done: that was a full cycle of focus and breaks.'
        : 'Break’s over. Back to DearIvy for your next focus interval.', 'dearivy-break')
    }
  }, [settings.focusMin, flushReading])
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

  // Card selection (Section 4.8.2): three cards at the topic's tier, four with hints for a Struggling topic.
  useEffect(() => {
    if (showCards === null) return
    const s = activeNote.subChapters.find((x) => x.id === showCards)
    setShowCards(null)
    if (!s?.cards.length) return
    const now = learnerNow()
    const t = topicOf(now, activeNote.topic)
    const cards = selectCards(s.cards, t.tier, t.level ?? 'progressing', (id) => Boolean(now.cards[id]))
    markShown(s.id)
    setPopup({ sub: s.id, title: s.title, topic: activeNote.topic, cards })
  }, [showCards, activeNote])

  // The guard is off in Ivy mode, the relaxed one (Section 4.2.3).
  const guardActive = laptopGuardActive(prefs.guardOn, mode, timer.running, timer.phase)
  const onLeave = useCallback(() => {
    logInterrupted()
    // Reading done during the reset interval isn't counted (Section 4.8.7).
    flushReading()
    addReading(Object.fromEntries(Object.entries(intervalRead.current).map(([k, v]) => [k, -v])))
    intervalRead.current = {}
    intervalNote.current = null
    setLost(timer.total - timer.remaining)
    timer.reset()
    setMood('playful')
  }, [timer, flushReading])
  useFocusGuard(guardActive, onLeave)
  // Opening DearIvy on another device (or in another tab) during focus resets the interval too (FR19).
  const [lostReason, setLostReason] = useState<string | null>(null)
  usePresence(user?.id ?? null, guardActive, useCallback(() => { setLostReason('DearIvy was opened on another device or tab'); onLeave() }, [onLeave]))
  // The alarm also rings when a fresh focus interval starts (not when a paused one carries on).
  const wasRunning = useRef(false)
  useEffect(() => {
    if (timer.running && !wasRunning.current && timer.phase === 'focus' && timer.remaining >= timer.total - 1) ring(prefs.alarm)
    wasRunning.current = timer.running
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timer.running])
  // The first focus interval asks once whether DearIvy may show break and review notifications.
  useEffect(() => {
    if (timer.running && (prefs.breakAlerts || prefs.reviewReminders) && typeof Notification !== 'undefined' && Notification.permission === 'default') void askToNotify()
  }, [timer.running, prefs.breakAlerts, prefs.reviewReminders])
  // 30 seconds before a break ends: a chime and, if DearIvy isn't on screen, a notification.
  const breakEnd = timer.running && timer.phase !== 'focus' ? timer.endsAt : null
  useEffect(() => {
    if (breakEnd === null || !prefs.breakAlerts) return
    const wait = breakEnd - 30_000 - Date.now()
    if (wait <= 0) return
    const t = window.setTimeout(() => {
      chime('soon')
      if (document.visibilityState !== 'visible') notify('Focus starts again in 30 seconds. Back to DearIvy.', 'dearivy-break')
    }, wait)
    return () => window.clearTimeout(t)
  }, [breakEnd, prefs.breakAlerts])

  // Phone link: once the phone page has been opened, the laptop listens for the paired phone and sends it the
  // timer's state, so the phone shows the same countdown. The phone also says whenever its timer page is hidden
  // ('away') or shown again ('back'). Focus can't run while the phone is away: after a 2.5 s grace period the
  // interval resets, whether focus was already running, was restarted here, or began after a break.
  // Pairing is required for Focus, Lecture and Review; Ivy mode works without a phone.
  // Every page load starts unpaired. Refreshing or closing the laptop page tells the phone, which unpairs too,
  // so the student has to scan a new code (or a remembered phone reconnects by itself).
  // Each pairing code has its own new channel and lasts two minutes. Whenever the phone unpairs, from either side,
  // or the code runs out, the laptop makes a new one, so a phone never sees a code it has already used.
  const [phoneCode, setPhoneCode] = useState<{ channel: string; expires: number } | null>(null)
  const phoneChannel = phoneCode?.channel ?? null
  const [phonePaired, setPhonePaired] = useState(false)
  const [phoneAway, setPhoneAway] = useState(false)
  // With the Focus guard off every mode works without a phone; one can still be paired from the Phone page.
  const needPhone = needsPhone(prefs.guardOn, mode, phonePaired)
  const renewPhoneCode = useCallback(() => setPhoneCode((old) => {
    if (old) sendGone(old.channel) // a phone still holding the old code goes back to its scanner
    return { channel: newChannel(), expires: Date.now() + CODE_LIFE_MS }
  }), [])
  useEffect(() => { if ((page === 'phone' || needPhone) && !phoneCode) renewPhoneCode() }, [page, needPhone, phoneCode, renewPhoneCode])
  useEffect(() => {
    if (!phoneCode || phonePaired) return
    const t = window.setTimeout(renewPhoneCode, Math.max(0, phoneCode.expires - Date.now()))
    return () => window.clearTimeout(t)
  }, [phoneCode, phonePaired, renewPhoneCode])
  // Browsers often drop a message sent while the page unloads (always, in Chrome, once the offline app is
  // installed), so the channel is also kept for this tab and the goodbye is sent again when the page reloads.
  // A tab that was closed is caught by the phone itself: the laptop sends its state every 20 s while paired, and
  // the phone unpairs after a minute of silence.
  useEffect(() => {
    try {
      const prev = sessionStorage.getItem(PHONE_CHANNEL_KEY)
      if (prev) { sendGone(prev); sessionStorage.removeItem(PHONE_CHANNEL_KEY) }
    } catch { /* storage blocked */ }
  }, [])
  useEffect(() => {
    if (!phoneChannel) return
    try { sessionStorage.setItem(PHONE_CHANNEL_KEY, phoneChannel) } catch { /* storage blocked */ }
    const bye = () => sendGone(phoneChannel)
    window.addEventListener('pagehide', bye)
    return () => window.removeEventListener('pagehide', bye)
  }, [phoneChannel])
  const phoneLabel = timer.phase === 'focus' ? `Focus ${(timer.completed % settings.longEvery) + 1} of ${settings.longEvery}` : timer.phase === 'long' ? 'Long break' : 'Break'
  const phoneState = (): LinkState => ({
    phase: timer.phase, running: timer.running, total: timer.total, label: phoneLabel,
    leftMs: timer.running && timer.endsAt ? Math.max(0, timer.endsAt - Date.now()) : timer.remaining * 1000,
    endsAt: timer.running ? timer.endsAt : null,
    reset: lostOnPhone ? lost : null,
    mode, alarm: prefs.alarm, guard: prefs.guardOn,
  })
  const phonePair = () => pairPayload({ remaining: timer.remaining, running: timer.running, onBreak: timer.phase !== 'focus', label: phoneLabel }, phoneCode)
  const phoneRef = useRef({ timer, onLeave, lost, lostOnPhone, phoneState, phonePair, guardOn: prefs.guardOn })
  phoneRef.current = { timer, onLeave, lost, lostOnPhone, phoneState, phonePair, guardOn: prefs.guardOn }
  const resetForPhone = useCallback(() => {
    const { timer: t, onLeave: leave, guardOn } = phoneRef.current
    if (guardOn && t.running && t.phase === 'focus') { setLostOnPhone(true); leave() }
  }, [])
  // Remembered phones (remember.ts): the key of the current pairing, if it is a remembered phone, and the code
  // last handed to a remembered phone, so its hello can be matched to it.
  const [rememberedPhones, setRememberedPhones] = useState(() => loadRemembered('phones'))
  const [phoneKey, setPhoneKey] = useState<string | null>(null)
  const offered = useRef<{ channel: string; key: string } | null>(null)
  const askedToRemember = useRef<string | null>(null)
  // The phone left: forget this pairing and show a new code.
  const phoneLeft = useCallback(() => {
    setPhonePaired(false); setPhoneAway(false); setPhoneKey(null)
    setPhoneCode({ channel: newChannel(), expires: Date.now() + CODE_LIFE_MS })
  }, [])
  // Unpaired here: tell the phone, which goes back to its scanner and doesn't reconnect by itself.
  const unpairPhone = useCallback(() => {
    setPhoneCode((old) => { if (old) sendUnpaired(old.channel); return { channel: newChannel(), expires: Date.now() + CODE_LIFE_MS } })
    setPhonePaired(false); setPhoneAway(false); setPhoneKey(null)
  }, [])
  // End session, from the reset notice on either device: the timer goes back to a fresh, stopped interval and the
  // phone unpairs, so the timer stays behind the pairing screen until the phone is paired again. The phone doesn't
  // reconnect by itself, even a remembered one: it shows Reconnect to my laptop instead.
  const endSession = useCallback((fromPhone: boolean) => {
    const t = phoneRef.current.timer
    if (t.running) t.pause()
    t.reset()
    setLost(null); setLostOnPhone(false); setLostReason(null); setMood('welcome')
    if (fromPhone) { phoneLeft(); return }
    setPhoneCode((old) => { if (old) sendEnded(old.channel); return { channel: newChannel(), expires: Date.now() + CODE_LIFE_MS } })
    setPhonePaired(false); setPhoneAway(false); setPhoneKey(null)
  }, [phoneLeft])
  const rememberPhone = useCallback(() => {
    if (!phoneChannel) return
    const key = newKey()
    askedToRemember.current = key
    sendRemember(phoneChannel, key)
  }, [phoneChannel])
  const forgetPhone = useCallback((key: string) => {
    forgetRemembered('phones', key)
    setRememberedPhones(loadRemembered('phones'))
    setPhoneKey((k) => (k === key ? null : k))
  }, [])
  // When the phone was last heard from, whether it said its screen is locked, and whether it sends heartbeats
  // (a phone page from before heartbeats only pings in its first seconds, so silence means nothing there).
  const phoneHeard = useRef({ at: 0, pairedAt: 0, locked: false, beats: false })
  useEffect(() => {
    if (!phoneChannel) return
    const heard = () => { phoneHeard.current.at = Date.now() }
    const stop = listenLink(phoneChannel, { ping: (t) => {
      const h = phoneHeard.current
      heard()
      if (h.pairedAt && Date.now() - h.pairedAt > 15_000) h.beats = true
      sendPong(phoneChannel, t)
    }, remembered: (name) => {
      const key = askedToRemember.current
      if (!key) return
      askedToRemember.current = null
      addRemembered('phones', { key, name, added: Date.now() })
      setRememberedPhones(loadRemembered('phones'))
      setPhoneKey(key)
    }, event: (e) => {
      const r = phoneRef.current
      heard()
      if (e === 'locked') phoneHeard.current.locked = true
      else if (e === 'back' || e === 'hello' || e === 'away') phoneHeard.current.locked = false
      if (e === 'hello') {
        phoneHeard.current = { at: Date.now(), pairedAt: Date.now(), locked: false, beats: false }
        setPhonePaired(true); setPhoneAway(false); sendState(phoneChannel, r.phoneState())
        setPhoneKey(offered.current?.channel === phoneChannel ? offered.current.key : null)
      }
      else if (e === 'unpair') phoneLeft()
      else if (e === 'away') setPhoneAway(true)
      else if (e === 'back' || e === 'locked') setPhoneAway(false) // a locked phone isn't being used
      else if (e === 'reset') resetForPhone()
      else {
        // Restart or End on the phone: answer the reset notice here the same way.
        if (e === 'end') { endSession(true); return } // End on the phone takes it back to its scanner
        if (r.lost !== null && r.lostOnPhone) { setLost(null); setLostOnPhone(false); setMood('welcome') }
        if (e === 'restart' && !r.timer.running) r.timer.start()
      }
    } })
    return stop
  }, [phoneChannel, resetForPhone, phoneLeft, endSession])
  // While no phone is paired, wait on each remembered phone's home channel and hand a fresh code to the one that
  // knocks. "R" on opening wakes a phone that is already waiting on its scan screen.
  useEffect(() => {
    if (phonePaired || !phoneChannel || !rememberedPhones.length) return
    return listenHome(rememberedPhones.map((p) => p.key), (key, m) => {
      if (m.kind === 'K') {
        if (offered.current?.channel === phoneChannel && offered.current.key !== key) return // one phone per code
        offered.current = { channel: phoneChannel, key }
        postHome(key, 'J|' + encodePair(phoneRef.current.phonePair()))
      } else if (m.kind === 'F') {
        forgetRemembered('phones', key, false)
        setRememberedPhones(loadRemembered('phones'))
      }
    }, (key) => postHome(key, 'R'))
  }, [phonePaired, phoneChannel, rememberedPhones])
  // A knock from the remembered phone that is paired right now means its page was reloaded or reopened without
  // getting the chance to say so: let the old pairing go, and the "R" above brings it back in on a fresh code.
  // The relay hands a new listener the last few seconds of its channel, which includes the knock that brought this
  // phone in, so knocks heard in the first seconds after pairing are that one, not a reload.
  // The phone is told too, so it never keeps showing a timer the laptop has let go of: if it is in fact still there,
  // it goes back to its scan screen and knocks again for the new code.
  useEffect(() => {
    if (!phonePaired || !phoneKey) return
    const since = Date.now()
    const channel = phoneChannel
    return listenHome([phoneKey], (_key, m) => {
      if (m.kind !== 'K' || Date.now() - since <= KNOCK_REPLAY_MS) return
      if (channel) sendGone(channel)
      phoneLeft()
    })
  }, [phonePaired, phoneKey, phoneChannel, phoneLeft])
  const focusRunning = timer.running && timer.phase === 'focus'
  // Lecture and Review have no timer, so leaving the phone's focus screen there covers the laptop until it's back.
  const [phoneGone, setPhoneGone] = useState(false)
  const studyNoTimer = (mode === 'lecture' || mode === 'review') && !timer.running
  useEffect(() => {
    if (!prefs.guardOn || !phonePaired || !phoneAway || !studyNoTimer) { setPhoneGone(false); return }
    const t = window.setTimeout(() => { setPhoneGone(true); setMood('playful') }, 4000)
    return () => window.clearTimeout(t)
  }, [prefs.guardOn, phonePaired, phoneAway, studyNoTimer])
  // During a break, in Ivy mode and with the Focus guard off the phone tells the student it is theirs to use, so
  // going to another app then doesn't unpair it. Once focus (or Lecture or Review) needs it again, the checks below start over.
  const phoneFree = isPhoneFree(prefs.guardOn, mode, timer.running, timer.phase)
  // A phone that left its timer (page closed, or another app) and doesn't come back is no longer paired: the laptop
  // shows a new code, so focus can't run again until the phone is back on the timer.
  useEffect(() => {
    if (!phonePaired || !phoneAway || !phoneChannel || phoneFree) return
    const t = window.setTimeout(() => { sendLeft(phoneChannel); phoneLeft() }, AWAY_UNPAIR_MS)
    return () => window.clearTimeout(t)
  }, [phonePaired, phoneAway, phoneChannel, phoneFree, phoneLeft])
  // A phone that has gone silent (closed without a word, battery, signal) is unpaired too, unless its screen is locked.
  // A phone in another app sends nothing, so free time doesn't count: the minute starts again when it ends.
  useEffect(() => {
    if (!phonePaired || !phoneChannel || phoneFree) return
    phoneHeard.current.at = Date.now()
    const id = window.setInterval(() => {
      const h = phoneHeard.current
      if (h.beats && !h.locked && !document.hidden && Date.now() - h.at > PHONE_SILENT_MS) { sendLeft(phoneChannel); phoneLeft() }
    }, 5000)
    return () => window.clearInterval(id)
  }, [phonePaired, phoneChannel, phoneFree, phoneLeft])
  // No phone, no focus: if the phone unpairs while focus runs, the timer stops.
  useEffect(() => { if (needPhone && focusRunning) timer.pause() }, [needPhone, focusRunning, timer])
  useEffect(() => {
    if (!prefs.guardOn || !phonePaired || !phoneAway || !focusRunning) return
    const t = window.setTimeout(resetForPhone, 4000) // long enough for a 'locked' to follow 'away'
    return () => window.clearTimeout(t)
  }, [prefs.guardOn, phonePaired, phoneAway, focusRunning, resetForPhone])
  // Send the phone every start, pause, reset and change of phase.
  const pausedLeft = timer.running ? null : timer.remaining
  useEffect(() => {
    if (phoneChannel && phonePaired) sendState(phoneChannel, phoneRef.current.phoneState())
  }, [phoneChannel, phonePaired, timer.phase, timer.running, timer.endsAt, pausedLeft, lost, lostOnPhone, mode, prefs.alarm, prefs.guardOn])
  // Heartbeat: the same state every 20 s, so the phone can tell the laptop is still there.
  useEffect(() => {
    if (!phoneChannel || !phonePaired) return
    const id = window.setInterval(() => sendState(phoneChannel, phoneRef.current.phoneState()), HEARTBEAT_MS)
    return () => window.clearInterval(id)
  }, [phoneChannel, phonePaired])
  // With a phone paired the cycle runs by itself, so the break and the next focus start without a click.
  const lastPhase = useRef(timer.phase)
  useEffect(() => {
    if (lastPhase.current === timer.phase) return
    lastPhase.current = timer.phase
    if (phonePaired && !timer.running) timer.start()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timer.phase])
  // Quiet mode: the computer's notification pop-ups stay muted while a focus interval runs.
  const quiet = useQuietMode(prefs.muteNotifs && timer.running && timer.phase === 'focus' && mode !== 'ivy')
  // Review reminders (E3): once a day at the student's time, when cards are due. Not during a focus interval.
  const dueTimes = useMemo(() => Object.values(learner.cards).map((c) => c.memory.due).sort((a, b) => a - b), [learner.cards])
  const [remind, dismissRemind] = useReviewReminder(prefs.reviewReminders, prefs.reminderAt, dueNow.length, dueTimes, timer.running && timer.phase === 'focus')
  // own study reminders from settings, as many as the student wants
  const [studyRemind, dismissStudyRemind] = useStudyReminders(prefs.studyReminders, timer.running && timer.phase === 'focus')
  // study checklist
  const [tasks, setTasksState] = useState<Task[]>(loadTasks)
  const setTasks = useCallback((xs: Task[]) => { setTasksState(xs); saveTasks(xs) }, [])
  const tasksLeft = tasks.filter((t) => !t.done).length

  const sub = activeNote.subChapters[subIdx] ?? activeNote.subChapters[0]
  // Count reading time while the part is open, the page is on screen and the student is in it.
  const readOpen = mode === 'focus' && reading && !page && !needPhone && Boolean(sub)
  const focusRef = useRef(false)
  useEffect(() => { focusRef.current = focusRunning }, [focusRunning])
  const [liveRead, setLiveRead] = useState<{ id: number; secs: number } | null>(null)
  useEffect(() => {
    if (!readOpen || !sub) return
    const id = sub.id, note = activeNote.id
    let last = Date.now(), unsaved = 0
    const tick = () => {
      const now = Date.now()
      const secs = Math.min(15, (now - last) / 1000)
      last = now
      if (document.visibilityState !== 'visible' || !document.hasFocus()) return
      pendingRead.current[id] = (pendingRead.current[id] ?? 0) + secs
      if (focusRef.current) {
        intervalRead.current[id] = (intervalRead.current[id] ?? 0) + secs
        intervalNote.current = note
      }
      unsaved += secs
      if (unsaved >= 60) { unsaved = 0; flushReading() }
      setLiveRead({ id, secs: readingOf(learnerNow(), id) + (pendingRead.current[id] ?? 0) })
    }
    const t = window.setInterval(tick, 5000)
    return () => { window.clearInterval(t); tick(); flushReading() }
  }, [readOpen, sub, activeNote.id, flushReading])
  // Mark as finished needs half the part's estimated reading time (238 words a minute, Section 4.8.1).
  const readSecs = !sub ? 0 : Math.max(readingOf(learner, sub.id), liveRead?.id === sub.id ? liveRead.secs : 0)
  const needSecs = sub ? Math.round((partWords(sub) / 238) * 60 / 2 * (fast ? 0.05 : 1)) : 0
  const finish = () => {
    if (!sub || readSecs < needSecs) return
    markRead(activeNote.id, activeNote.subChapters.indexOf(sub))
    setMood('welcome')
    // The pop-up appears once for each sub-chapter (CardShown, FR6); a topic reset clears the flag.
    if (sub.cards.length && !wasShown(learnerNow(), sub.id)) setPendingCards(sub.id)
  }
  const nextUnread = activeNote.subChapters.findIndex((s) => !finished.has(s.id))
  // Opening a note starts at its first unread part.
  const firstUnread = (m: Material) => Math.max(0, m.sections.findIndex((_, i) => !m.read?.includes(i)))
  const studyMaterial = (m: Material) => {
    setActiveNum(m.num); setSubIdx(firstUnread(m)); setPendingCards(null); setShowCards(null)
    setMode('focus'); setPage(null); setReading(true)
  }
  // Choosing notes during focus: the same file carries on where the student was; another one starts at its first unread part.
  const pickNote = (m: Material) => {
    if (m.num !== activeNote.id) { setActiveNum(m.num); setSubIdx(firstUnread(m)); setPendingCards(null) }
    setReading(true)
  }
  const lectureMaterial = (m: Material) => { setDeckId(m.id); setSlide(0); setMode('lecture'); setPage(null) }

  const goMode = (m: Mode) => {
    setMode(m)
    setPage(null)
    setMenuOpen(false)
    if (m !== 'focus' && mood === 'rest') setMood('welcome')
  }
  const openPage = (p: Page) => { setPage(p); setMenuOpen(false) }
  // The menu and its pages stay locked for the whole focus interval, paused or not, so nothing pulls the student away.
  // They open again on a break, or after the interval is reset.
  const menuLocked = timer.phase === 'focus' && (timer.running || timer.progress > 0)
  const closeMenuCb = useCallback(() => setMenuOpen(false), [])

  // Every topic the student has cards in, with its live mastery, support level and tier.
  const topics = useMemo<Topic[]>(() => {
    const names = [...new Set([...catalog.map((c) => c.topic), ...Object.keys(learner.topics)])]
    return names.map((name, i) => {
      const t = topicOf(learner, name)
      return { id: i + 1, name, mastery: t.mastery, level: t.level ?? 'new', tier: t.tier }
    })
  }, [catalog, learner])
  const questionById = useMemo(() => new Map(catalog.map((c) => [c.id, c.question])), [catalog])
  // Spoiler lock: the review card left on screen with its answer still hidden.
  const reviewCard = mode !== 'review' && !revealed ? queue[reviewed] : undefined
  const hiddenCard = reviewCard ? { question: reviewCard.question, answer: reviewCard.answer, topic: reviewCard.topic, hint: reviewCard.hint } : null
  const partsDone = useMemo(() => ({ done: readyNotes.reduce((n, m) => n + (m.read?.length ?? 0), 0), total: readyNotes.reduce((n, m) => n + m.sections.length, 0) }), [readyNotes])
  // Entering Review fixes today's queue, so it doesn't reshuffle while the student works through it.
  const firstReview = useRef(true)
  useEffect(() => {
    if (mode !== 'review') return
    setQueue(dueQueue(learnerNow(), catalog, Date.now(), prefs.dailyReviews))
    setRevealed(false) // Review opens on a hidden answer, so the spoiler lock must see it as hidden too
    if (!firstReview.current || !params.get('reviewed')) setReviewed(0)
    firstReview.current = false
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode])
  const showMood = (r: { level: SupportLevel; firstMastered: boolean }) =>
    setMood(r.level === 'struggling' ? 'empathetic' : r.level === 'mastered' && r.firstMastered ? 'celebrate' : 'welcome')
  const effMood: IvyMood = alert ? 'alert' : mood

  // Zone 7: Ivy's one-line hint, worded for the mode and her current state (Table 4.3).
  let hint: string | null = null
  if (mode === 'ivy') hint = null
  else if (alert) hint = moodHints.alert!
  else if (mode === 'focus' && pendingCards !== null) hint = 'nice work. Your study cards will pop up when this focus interval ends.'
  else if (mode === 'focus' && moodHints[mood]) hint = moodHints[mood]!
  else if (mode === 'focus') hint = reading ? 'mark the part as finished when you’re done, and I’ll check in.' : 'one sub-chapter at a time. I’ll hold your cards until the break.'
  else if (mode === 'lecture') hint = 'highlight anything that looks unfamiliar.'
  else if (mode === 'review') hint = reviewed >= queue.length ? 'that’s everything for today. Well done.' : revealed ? 'missed it? Again just means you’ll see it sooner.' : 'answer in your own words, then press Enter.'

  // Zone 6 follows the mode (Focus mode shows the study streak instead).
  const weekMin = Math.round(week.focusWeek.reduce((a, b) => a + b, 0))
  const stat = mode === 'lecture'
    ? deck ? { value: (deck.start + slide) / deck.total, title: deck.title, sub: `Slides covered · ${deck.start + slide} of ${deck.total}` }
      : { value: 0, title: 'No slides yet', sub: 'Upload a PowerPoint or slide PDF' }
    : mode === 'review'
      ? { value: queue.length ? Math.min(1, reviewed / queue.length) : 1, title: 'Today’s reviews', sub: `${Math.min(reviewed, queue.length)} of ${queue.length} done` }
      : { value: Math.min(1, weekMin / 600), title: 'This week', sub: `${Math.floor(weekMin / 60)} h ${weekMin % 60} m focused`, hint: 'Weekly goal: 10 hours' }

  const theme = themes[prefs.theme]
  // The student picks which modes get their background and appearance; the rest stay plain and calm.
  const styled = prefs.styleModes.includes(mode)
  const gated = !page && needPhone && !!phoneChannel // the pairing panel stands in for the mode
  const light = mode === 'lecture' && !page && !styled && !gated
  const look = styled ? prefs : defaultPrefs
  const bgClass = light ? 'bg-light' : styled ? `bg-${prefs.bg.toLowerCase()}` : 'bg-plain'
  // Battery saver: slow background motion is redrawn less often on phones, and stops on a low battery or when asked.
  const power = usePowerLevel(prefs.power)
  useLoopPacing(appRef, look.motion === 'Still' || power === 'saver' ? 'hold' : power === 'light' ? 'step' : 'run')

  return (
    <div ref={appRef} className={`app mode-${mode} ${bgClass} ${light ? 'light' : ''} ${look.glass === 'Solid' ? 'solid' : ''} glass-${look.glass.toLowerCase()} motion-${look.motion.toLowerCase()} corners-${prefs.corners.toLowerCase()} glow-${look.glow.toLowerCase()} ${look.accentShift ? 'accent-shift' : ''} power-${power} ${entered ? 'entered' : ''}`}
      style={{ ['--accent' as string]: light ? theme.deep : theme.light, ['--base-accent' as string]: light ? theme.deep : theme.light, ['--accent-deep' as string]: theme.deep }}>
      {styled && animatedBgs.includes(prefs.bg) && <ChromeBackdrop variant={prefs.bg.toLowerCase() as Variant} />}
      {styled && <BackdropOverlay kind={prefs.overlay} power={power} />}
      {prefs.colourTemp !== 'Neutral' && <div className={`colour-temp temp-${prefs.colourTemp.toLowerCase()}`} aria-hidden="true" />}
      {styled && prefs.bg === 'Custom' && prefs.customBg && <CustomBackdrop src={prefs.customBg} dim={prefs.bgDim} blur={prefs.bgBlur} />}

      {/* Zone 1: menu and brand */}
      <div className="zone z-tl">
        <button className="glass icon-btn" data-menu-toggle aria-label="Menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>
          <span className="burger" />
        </button>
        <span className="brand display"><IvyMark mood={effMood} size={22} /> DearIvy</span>
        {menuOpen && <Menu page={page} onPick={openPage} onClose={closeMenuCb}
          notes={{ checklist: tasks.length ? `${tasksLeft} left` : undefined, notes: `${library.length} note${library.length === 1 ? '' : 's'}`, phone: 'Pair', reports: 'Weekly', account: user ? user.name.split(/\s+/)[0] : 'Log in' }}
          locked={menuLocked}
          onInstall={installer.canInstall ? () => { setMenuOpen(false); void installer.install() } : undefined} />}
      </div>

      {/* Zone 2: Ivy's motivation quote */}
      <QuoteCard shown={prefs.showQuote} onShow={(showQuote) => setPrefs({ showQuote })} compact={!!page || gated || mode === 'lecture' || mode === 'ivy' || (mode === 'focus' && reading)} />

      {/* Zone 3: the centre holds only the current task */}
      <main className={`centre ${page || gated ? 'has-panel' : ''}`}>
        {page && menuLocked && page !== 'checklist' ? (
          <Panel key="locked" title={pageTitles[page]} onClose={() => setPage(null)}>
            <div className="settings-locked" role="status">
              <Lock size={34} />
              <h3 className="display">The menu is locked while you focus</h3>
              <p>Stay with your notes for now. The menu opens again on your next break, or if you reset this focus interval.</p>
              <div className="panel-actions" style={{ justifyContent: 'center' }}><button className="btn btn-accent" onClick={() => setPage(null)}>Back to focus</button></div>
            </div>
          </Panel>
        ) : page ? (
          <Panel key={page} title={page === 'dashboard' ? dashboardTitle(new Date().getHours(), user?.name) : pageTitles[page]} onClose={() => { setPage(null); setAlert(false) }} wide={page === 'settings' || page === 'phone'}>
            {page === 'dashboard' && <Dashboard topics={topics} week={week} reviewsDue={dueNow.length} onReview={() => goMode('review')} parts={partsDone}
              learner={learner} questionOf={(id) => questionById.get(id)} />}
            {page === 'checklist' && <Checklist tasks={tasks} set={setTasks} onFocus={() => { setPage(null); goMode('focus'); if (!timer.running) timer.start() }} />}
            {page === 'notes' && <NotesCards user={user} setUser={setUser} onStudy={studyMaterial} onLecture={lectureMaterial} onAccount={() => setPage('account')} />}
            {page === 'reports' && <Reports week={week} />}
            {page === 'phone' && phoneCode && <PhoneFocus code={phoneCode} paired={phonePaired} guardOn={prefs.guardOn} remembered={rememberedPhones} currentKey={phoneKey}
              onRemember={rememberPhone} onForget={forgetPhone} onUnpair={unpairPhone} site={prefs.phoneSite} remaining={timer.remaining} running={timer.running} onBreak={timer.phase !== 'focus'} label={phoneLabel} />}
            {page === 'settings' && <Settings prefs={prefs} set={setPrefs} saveError={saveError} quiet={quiet} />}
            {page === 'account' && <Account user={user} setUser={setUser} onAlert={setAlert} spotifyNotice={spotifyNotice}
              topics={topics.map((t) => t.name)}
              onReset={(topic) => {
                if (topic === null) { resetTopics(); clearReads() }
                else {
                  // The topic's sub-chapters, so their study cards pop up again (Section 4.6.7).
                  const mats = library.filter((m) => topicName(m) === topic)
                  resetTopics([topic], () => mats.flatMap((m) => m.sections.map((_, i) => m.num * 100 + i)))
                  clearReads(topic)
                }
                setMood('welcome')
              }}
              spotifyUrl={prefs.spotifyUrl} onPlaySpotify={(spotifyUrl) => { spotifyFull.activate(); setPrefs({ spotifyUrl }) }} spotifyFull={spotifyFull}
              exportExtra={() => ({
                settings: { ...prefs, customBg: prefs.customBg ? 'a picture kept on this device' : null }, topics, learnerModel: learnerNow(), thisWeek: week,
                notes: readyNotes.map((m) => ({ title: m.title, topic: m.topic, file: m.fileName, added: m.addedAt, parts: m.sections.map((x) => ({ title: x.title, text: x.paragraphs })), partsRead: m.read ?? [], cards: m.cards })),
              })} />}
          </Panel>
        ) : needPhone && phoneCode ? (
          <Panel title="Pair your phone to begin" onClose={() => goMode('ivy')} wide>
            <p className="pair-gate">Focus, Lecture and Review need your phone on the DearIvy timer, so it stays out of reach while you study. Ivy mode works without it.</p>
            <PhoneFocus code={phoneCode} paired={false} remembered={rememberedPhones} currentKey={null}
              onRemember={rememberPhone} onForget={forgetPhone} onUnpair={unpairPhone} site={prefs.phoneSite} remaining={timer.remaining}
              running={timer.running} onBreak={timer.phase !== 'focus'} label={phoneLabel} />
            <UploadPrompt files={library} onClassroom={() => openPage('notes')} />
            <div className="panel-actions"><button className="btn btn-ghost" onClick={() => goMode('ivy')}>Go to Ivy mode</button></div>
          </Panel>
        ) : mode === 'focus' ? (
          <FocusMode note={activeNote} clock={prefs.clock} timer={timer} longEvery={settings.longEvery} guardOn={prefs.guardOn} muted={quiet === 'on'} reading={reading} setReading={setReading}
            subIdx={subIdx} setSubIdx={setSubIdx} finished={finished} onFinish={finish} readSecs={readSecs} needSecs={needSecs}
            files={library} onPickNote={pickNote} grow={grow} />
        ) : mode === 'lecture' ? (
          deck ? <LectureMode slide={slide} setSlide={setSlide} deck={deck} decks={decks} onDeck={(id) => { setDeckId(id); setSlide(0) }} />
            : <Panel title="No slides yet" onClose={() => goMode('focus')}>
              <p>Lecture mode opens the slides in your notes. Upload a PowerPoint or a slide-style PDF under Notes &amp; cards, or import one from Google Classroom.</p>
              <div className="panel-actions"><button className="btn btn-accent" onClick={() => openPage('notes')}>Go to Notes &amp; cards</button></div>
            </Panel>
        ) : mode === 'review' ? (
          <ReviewMode queue={queue} done={reviewed} onRevealChange={setRevealed} onBack={() => goMode('focus')}
            intervals={(c) => intervalLabels(learner, c.id)} struggling={(c) => learner.topics[c.topic]?.level === 'struggling'}
            onRate={(c, r, d) => {
              const res = rate(c, r, 'review', Math.round(d.seconds * 1000), Date.now(), { score: d.score, answer: d.answer, by: d.by })
              setReviewed((n) => n + 1)
              if (reviewed + 1 >= queue.length) setMood('celebrate')
              else showMood(res)
            }} />
        ) : (
          <IvyMode name={user?.name} reviewsDue={dueNow.length} topics={topics} focusMin={weekMin} hiddenCard={hiddenCard}
            nextPart={activeNote.subChapters[nextUnread === -1 ? 0 : nextUnread]?.title ?? ''}
            onAction={(a) => {
              if (a === 'read') { setSubIdx(nextUnread === -1 ? 0 : nextUnread); setReading(true); goMode('focus') }
              else if (a === 'focus') { setReading(false); goMode('focus'); if (!timer.running) timer.start() }
              else goMode(a)
            }} />
        )}
      </main>

      {/* Zone 7: Ivy hint above the dock */}
      {hint && !page && !gated && (
        <div key={hint} className="ivy-hint glass" role="status"><IvyMark mood={effMood} size={16} /> <span><b>Ivy</b> · {hint[0].toUpperCase() + hint.slice(1)}</span></div>
      )}

      {/* small checklist beside the timer in Focus mode */}
      {mode === 'focus' && !page && !gated && !popup && <FocusChecklist tasks={tasks} set={setTasks} onOpen={() => setPage('checklist')} reading={reading} quoteShown={prefs.showQuote} />}

      {/* Study reminder, the student's own times */}
      {studyRemind && !page && !popup && (
        <div className="remind-toast glass" role="status">
          <IvyMark mood="welcome" size={18} />
          <span><b>Ivy</b> · {studyRemind.label ? <>Time to study: {studyRemind.label.replace(/[.!?]+$/, '')}.</> : 'It’s study time!'}{tasksLeft ? ` ${tasksLeft} thing${tasksLeft === 1 ? '' : 's'} left on your checklist.` : ''}</span>
          <button className="btn btn-accent sm" onClick={() => { dismissStudyRemind(); goMode('focus'); if (!timer.running) timer.start() }}>Start focus</button>
          {tasks.length > 0 && <button className="btn btn-ghost sm" onClick={() => { dismissStudyRemind(); setPage('checklist') }}>Checklist</button>}
          <button className="btn btn-ghost sm" onClick={dismissStudyRemind}>Later</button>
        </div>
      )}

      {/* Review reminder (E3) */}
      {!studyRemind && remind > 0 && !page && !gated && !popup && mode !== 'review' && (
        <div className="remind-toast glass" role="status">
          <IvyMark mood="welcome" size={18} />
          <span><b>Ivy</b> · {remind} card{remind === 1 ? ' is' : 's are'} due for review today.</span>
          <button className="btn btn-accent sm" onClick={() => { dismissRemind(); goMode('review') }}>Review now</button>
          <button className="btn btn-ghost sm" onClick={dismissRemind}>Later</button>
        </div>
      )}

      {/* Zone 4: music */}
      <MusicPlayer onBreak={timer.running && timer.phase !== 'focus'} musicInBreaks={prefs.musicInBreaks} spotifyUrl={prefs.spotifyUrl} full={spotifyFull} />

      {/* Zone 5: dock */}
      <Dock mode={page ? ('' as Mode) : mode} onChange={goMode} />

      {/* Zone 6: the study streak in Focus mode, a progress ring in the others */}
      {mode === 'focus'
        ? <StreakStat streak={studyStreak(learner)} done={timer.phase === 'long' ? settings.longEvery : timer.completed % settings.longEvery} cycle={settings.longEvery} bump={streakBump} />
        : <CornerStat {...stat} />}

      {popup && (
        <StudyCardModal key={popup.sub} title={popup.title} topic={popup.topic} cards={popup.cards}
          struggling={learner.topics[popup.topic]?.level === 'struggling'}
          intervals={(c) => intervalLabels(learner, c.id)}
          onRate={(c, r, d) => {
            const res = rate({ id: c.id, topic: popup.topic }, r, 'popup', Math.round(d.seconds * 1000), Date.now(), { score: d.score, answer: d.answer, by: d.by })
            showMood(res)
            return res
          }}
          onSupport={(action) => {
            // Support actions are recommendations; the choice is logged for the reports (Section 4.8.5).
            noteSupport(popup.topic, 'reread', action !== null)
            noteSupport(popup.topic, 'extra-pomodoro', action === 'extra-pomodoro')
            if (!action) return
            const at = activeNote.subChapters.findIndex((x) => x.id === popup.sub)
            if (at >= 0) setSubIdx(at)
            setReading(true)
            goMode('focus')
            // On a break the extra Pomodoro is the next focus interval; otherwise it starts now.
            if (action === 'extra-pomodoro' && !timer.running && timer.phase === 'focus') timer.start()
          }}
          onDone={() => setPopup(null)} />
      )}
      {!splash && !user && !guest && <AuthScreen onDone={setUser} onGuest={lookAround} />}
      {splash && <Splash onDone={endSplash} />}
      {phoneGone && lost === null && (
        <div className="overlay" role="alertdialog" aria-modal="true" aria-labelledby="gone-t">
          <div className="glass reset">
            <IvyMark mood="playful" size={40} />
            <h3 id="gone-t" className="display">Back to your phone’s focus screen</h3>
            <p>You left the DearIvy screen on your phone, so {mode === 'lecture' ? 'the lecture' : 'your review'} is on hold.</p>
            <p className="reset-blocked" role="status">Open DearIvy on your phone again to carry on. This closes by itself.</p>
            <div className="controls">
              <button className="btn btn-ghost" onClick={() => { unpairPhone(); goMode('ivy') }}>Unpair and go to Ivy mode</button>
            </div>
          </div>
        </div>
      )}
      {lost !== null && (
        <ResetNotice lostSeconds={lost} where={lostOnPhone ? 'the focus screen on your phone' : 'DearIvy'} reason={lostOnPhone ? undefined : lostReason ?? undefined}
          blocked={prefs.guardOn && phonePaired && phoneAway ? 'Open the DearIvy timer on your phone again to restart. Focus only counts while it’s on screen.' : undefined}
          onUnpair={() => { unpairPhone(); setLost(null); setLostOnPhone(false); setLostReason(null); setMood('welcome') }}
          onRestart={() => { setLost(null); setLostOnPhone(false); setLostReason(null); setMood('welcome'); timer.start() }}
          onEnd={() => endSession(false)} />
      )}
    </div>
  )
}
