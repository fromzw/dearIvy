import { useCallback, useEffect, useRef, useState } from 'react'
import { Splash } from '../components/Splash'
import { ChromeBackdrop } from '../components/ChromeBackdrop'
import { IvyMark } from '../components/IvyMark'
import { fmt } from '../components/TimerRing'
import { decodePair, encodePair, pairExpired, type PairPayload } from './pairing'
import { ResetNotice } from '../components/ResetNotice'
import { HEARTBEAT_MS, LAPTOP_SILENT_MS, listenLink, sendLink, sendPing, sendRemembered, type LinkPhase, type LinkState } from './link'
import { addRemembered, forgetRemembered, listenHome, loadRemembered, phoneName, post as postHome } from './remember'
import { QrScanner } from './QrScanner'
import { sessionEndedNotice } from './session'
import { useKeepAwake } from './keepAwake'
import { allowLockDetection, canTellLock, lockedSince, onLock, startIfAllowed } from './screenLock'
import { applyFont } from '../fonts'
import { loadPrefs } from '../prefs'
import { phoneGuardOn } from '../hooks/guardRules'
import { useLoopPacing, usePowerLevel } from '../lib/power'

const phonePrefs = loadPrefs()
applyFont(phonePrefs.font)
// The screen stays on for a whole session, so after this long without a touch the timer dims to mostly black.
const DIM_AFTER_MS = 30_000

const query = new URLSearchParams(location.search)
const noSplash = query.has('nosplash')
// ?pair=<code text> opens straight on the timer, for demos and tests.
const startPair = query.get('pair')

/** Phone companion: splash, scan the laptop's QR code, then a landscape timer and nothing else. */
export default function PhoneApp() {
  // A code works once: reloading the phone page, or opening a code this phone already used, unpairs.
  const [start] = useState(() => {
    // A reload while paired: the goodbye sent on the way out often gets lost, so say it again now.
    try {
      const prev = sessionStorage.getItem(ACTIVE_KEY)
      if (prev) { sessionStorage.removeItem(ACTIVE_KEY); sendLink(prev, 'unpair') }
    } catch { /* storage blocked */ }
    const p = startPair ? decodePair(startPair) : null
    if (!p?.channel) return { pair: p, why: null }
    const used = usedChannel(p.channel)
    if (!used && !pairExpired(p)) return { pair: p, why: null }
    if (used) sendLink(p.channel, 'unpair')
    history.replaceState(null, '', location.pathname + '?phone&nosplash')
    return { pair: null, why: used
      ? 'This page was refreshed, so your phone was unpaired. Scan the new code on your laptop.'
      : 'That code has expired. Scan the new code on your laptop.' }
  })
  const [notice, setNotice] = useState<string | null>(start.why)
  const [pair, setPair] = useState<PairPayload | null>(start.pair)
  const [splash, setSplash] = useState(!noSplash && !pair) // a scanned link goes straight to the timer
  const endSplash = useCallback(() => setSplash(false), [])

  // Whether the current code came from a remembered laptop rather than a scan.
  const viaHome = useRef(false)
  const onCode = useCallback((text: string, fromHome = false) => {
    viaHome.current = fromHome
    const p = decodePair(text)
    if (!p) return
    if (p.channel && usedChannel(p.channel)) { setNotice('That code was already used. Wait for the new code on your laptop and scan again.'); return }
    if (pairExpired(p)) { setNotice('That code has expired. Scan the new code on your laptop.'); return }
    navigator.vibrate?.(40)
    setNotice(null)
    setPair(p)
  }, [])

  // Remembered laptops (remember.ts): on the scan screen the phone waits on each one's home channel and knocks, and
  // pairs with the fresh code it is handed. It knocks by itself when DearIvy is opened and after the laptop page
  // was refreshed or closed, but not after the student chose to pair again or unpaired on the laptop.
  const [laptops, setLaptops] = useState(() => loadRemembered('laptops'))
  const auto = useRef(!startPair)
  // It keeps listening while paired too, only so that it hears when the laptop forgets it.
  const scanning = !pair
  const scanningRef = useRef(scanning)
  useEffect(() => { scanningRef.current = scanning }, [scanning])
  // iPhone Safari can drop these connections while the phone is in another app (which is also what resets focus),
  // so they are opened again whenever the page comes back on screen and when the student taps Reconnect.
  const [homeEpoch, setHomeEpoch] = useState(0)
  useEffect(() => {
    const back = () => { if (document.visibilityState === 'visible') setHomeEpoch((n) => n + 1) }
    document.addEventListener('visibilitychange', back)
    window.addEventListener('pageshow', back)
    return () => { document.removeEventListener('visibilitychange', back); window.removeEventListener('pageshow', back) }
  }, [])
  useEffect(() => {
    if (!laptops.length) return
    const wants = () => scanningRef.current && auto.current
    return listenHome(laptops.map((l) => l.key), (key, m) => {
      if (m.kind === 'J') { if (wants()) onCode(m.code, true) }
      else if (m.kind === 'R') { if (wants()) postHome(key, 'K') }
      else if (m.kind === 'F') { forgetRemembered('laptops', key, false); setLaptops(loadRemembered('laptops')) }
    }, (key) => { if (wants()) postHome(key, 'K') })
  }, [laptops, onCode, homeEpoch])
  // Back on the scan screen: knock once, in case the laptop is already open and waiting.
  useEffect(() => {
    if (scanning && auto.current) laptops.forEach((l) => postHome(l.key, 'K'))
  }, [scanning, laptops])
  const reconnect = () => {
    auto.current = true
    setHomeEpoch((n) => n + 1) // a fresh connection knocks as soon as it opens
    setNotice('Looking for your laptop. Open DearIvy on it and it connects by itself.')
  }
  const forgetLaptops = () => {
    laptops.forEach((l) => forgetRemembered('laptops', l.key))
    setLaptops([])
    setNotice(null)
  }
  const remember = useCallback((key: string) => {
    addRemembered('laptops', { key, name: 'Laptop', added: Date.now() })
    setLaptops(loadRemembered('laptops'))
  }, [])

  // Pair again: back to the scanner, with the link in the address bar dropped so a reload doesn't reopen the old pair.
  const pairAgain = useCallback((why?: string, reconnect = false) => {
    auto.current = reconnect
    setPair(null)
    setNotice(why ?? null)
    history.replaceState(null, '', location.pathname + '?phone&nosplash')
  }, [])
  const laptopGone = useCallback((why: 'gone' | 'unpaired' | 'ended' | 'silent' | 'left') => {
    if (why === 'ended') pairAgain(sessionEndedNotice('laptop', laptops.length > 0))
    else if (why === 'unpaired') pairAgain('Your phone was unpaired on your laptop. Scan the new code to pair again.')
    else if (why === 'left') pairAgain('You were away from the DearIvy timer too long, so your phone was unpaired. Scan the new code to pair again.', true)
    // A code from a remembered laptop that then went quiet: knock again for a fresh one rather than wait for a scan.
    else if (why === 'silent' && viaHome.current) pairAgain('Your laptop didn’t answer that code. Looking for it again…', true)
    else if (why === 'silent') pairAgain('Your laptop didn’t answer, so this code may have been replaced. Scan the code on your laptop now.')
    else pairAgain('Your laptop page was refreshed or closed, so your phone was unpaired. Scan the new code to carry on.', true)
  }, [pairAgain, laptops.length])

  // Battery: this page is always on a phone, with the screen kept on, so the background is redrawn about 12 times a
  // second rather than 60 to 120 (it moves too slowly to tell). While paired, half a minute without a touch
  // dims the timer: the background fades to black, which an OLED screen shows by switching those pixels off, and
  // stops moving. Any touch brings it back. Battery saver Off in Settings keeps the full look.
  const root = useRef<HTMLDivElement>(null)
  const power = usePowerLevel(phonePrefs.power, true)
  const [dim, setDim] = useState(false)
  useEffect(() => {
    if (!pair || power === 'full') { setDim(false); return }
    let t = 0
    const wake = () => { setDim(false); window.clearTimeout(t); t = window.setTimeout(() => setDim(true), DIM_AFTER_MS) }
    wake()
    window.addEventListener('pointerdown', wake)
    return () => { window.removeEventListener('pointerdown', wake); window.clearTimeout(t) }
  }, [pair, power])
  useLoopPacing(root, dim || power === 'saver' ? 'hold' : power === 'light' ? 'step' : 'run')

  return (
    <div className={`phone-app ${dim ? 'dimmed' : ''}`} ref={root}>
      <div className="app bg-chrome phone-bg"><ChromeBackdrop variant="chrome" /></div>
      {pair ? <PhoneTimer key={encodePair(pair)} pair={pair} onExit={() => pairAgain(sessionEndedNotice('phone', laptops.length > 0))} onPairAgain={() => pairAgain()} onLaptopGone={laptopGone} onRemember={remember} /> : (
        <main className="pair-screen">
          <span className="brand display"><IvyMark size={22} /> DearIvy</span>
          <h1 className="display">Scan to focus</h1>
          {notice && <p className="pair-notice" role="status">{notice}</p>}
          <p className="pair-sub">On your laptop, open the menu and choose <b>Phone focus mode</b>, then point your camera at the code.</p>
          {laptops.length > 0 && (
            <p className="pair-remembered">
              <button className="btn btn-accent sm" onClick={reconnect}>Reconnect to my laptop</button>
              <button className="btn btn-ghost sm" onClick={forgetLaptops}>Forget</button>
            </p>
          )}
          <QrScanner onCode={onCode} />
          {homeScreenTip && <p className="pair-tip">For full screen on iPhone, tap <b>Share</b> then <b>Add to Home Screen</b>, open DearIvy from your Home Screen and scan the code here instead of with the Camera app.</p>}
        </main>
      )}
      {splash && <Splash onDone={endSplash} />}
    </div>
  )
}

/** iPhone Safari only lets videos go full screen; a page opened from the Home Screen runs without the browser bars. */
const homeScreenTip = (() => {
  const nav = navigator as Navigator & { standalone?: boolean }
  const ios = /iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  const standalone = nav.standalone === true || window.matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches
  return ios && !standalone && !document.documentElement.requestFullscreen
})()

/** Enter full screen where the browser allows it (Android, iPad), then try for landscape. */
function goFullscreen() {
  const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void }
  const d = document as Document & { webkitFullscreenElement?: Element | null }
  if (document.fullscreenElement || d.webkitFullscreenElement) return
  const o = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }
  const req = el.requestFullscreen ? el.requestFullscreen() : el.webkitRequestFullscreen?.()
  Promise.resolve(req).then(() => o.lock?.('landscape')).catch(() => {})
}

/** The channel this tab is paired on right now, so a reload can tell the laptop. */
const ACTIVE_KEY = 'dearivy.phoneActive'

/** Channels this phone has opened. A pairing works once, so a reload or a second scan of the same code unpairs. */
const USED_KEY = 'dearivy.phoneUsed'
function usedList(): string[] {
  try { return JSON.parse(localStorage.getItem(USED_KEY) ?? '[]') as string[] } catch { return [] }
}
function usedChannel(ch: string) { return usedList().includes(ch) }
function markUsed(ch: string) {
  try { localStorage.setItem(USED_KEY, JSON.stringify([ch, ...usedList().filter((c) => c !== ch)].slice(0, 30))) } catch { /* private mode */ }
}

/** A focus interval the phone walked away from, kept so that closing the tab and opening the link again cannot pick it back up. */
const LEFT_KEY = 'dearivy.phoneLeft'
type LeftRecord = { code: string; lost: number }
function loadLeft(code: string): LeftRecord | null {
  try {
    const r = JSON.parse(localStorage.getItem(LEFT_KEY) ?? 'null') as LeftRecord | null
    return r && r.code === code ? r : null
  } catch { return null }
}
function saveLeft(r: LeftRecord | null) {
  try { if (r) localStorage.setItem(LEFT_KEY, JSON.stringify(r)); else localStorage.removeItem(LEFT_KEY) } catch { /* private mode */ }
}

/**
 * The phone's focus guard, matching the laptop's: switching app, going to the home screen, locking the phone or
 * closing the tab during a focus interval resets it. A phone often freezes the page while it is away, so the time
 * away is measured when the page comes back instead of relying on a timer firing in the background.
 */
function usePhoneGuard(active: boolean, h: { leave: () => void; away: (closing: boolean) => void; close: () => void; stay: () => void }, graceMs = 2000) {
  const cb = useRef(h)
  cb.current = h

  useEffect(() => {
    if (!active) return
    let leftAt: number | null = null
    let timer: number | undefined
    // Locking the phone isn't leaving: where the browser can tell (see screenLock.ts), a lock is let through.
    const fire = () => {
      window.clearTimeout(timer)
      const locked = leftAt !== null && lockedSince(leftAt)
      leftAt = null
      if (locked) cb.current.stay(); else cb.current.leave()
    }
    const away = (closing = false) => {
      if (leftAt !== null) return
      leftAt = Date.now()
      cb.current.away(closing)
      timer = window.setTimeout(fire, graceMs) // runs if the page stays awake, e.g. split screen or a pulled-down shade
    }
    const back = () => {
      if (leftAt === null) return
      if (Date.now() - leftAt >= graceMs) fire()
      else { window.clearTimeout(timer); leftAt = null; cb.current.stay() }
    }
    const onVisibility = () => (document.hidden ? away() : back())
    const onBlur = () => away()
    const onPageHide = () => { cb.current.close(); away(true) } // the tab is closing, reloading or being put away

    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('blur', onBlur)
    window.addEventListener('focus', back)
    window.addEventListener('pageshow', back)
    window.addEventListener('pagehide', onPageHide)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('blur', onBlur)
      window.removeEventListener('focus', back)
      window.removeEventListener('pageshow', back)
      window.removeEventListener('pagehide', onPageHide)
    }
  }, [active, graceMs])
}

type View = { phase: LinkPhase; running: boolean; end: number; left: number; total: number; label: string; mode?: LinkState['mode']; guard?: boolean }

/** A soft two-note chime made on the spot, so there is no sound file to load. */
let audio: AudioContext | null = null
function unlockAudio() {
  try {
    audio ??= new AudioContext()
    void audio.resume()
  } catch { /* no Web Audio */ }
}
function chime() {
  if (!audio) return
  const t = audio.currentTime
  for (const [i, f] of [660, 880, 660, 880].entries()) {
    const o = audio.createOscillator(), g = audio.createGain()
    o.type = 'sine'; o.frequency.value = f
    g.gain.setValueAtTime(0.0001, t + i * 0.28)
    g.gain.exponentialRampToValueAtTime(0.35, t + i * 0.28 + 0.02)
    g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.28 + 0.6)
    o.connect(g).connect(audio.destination)
    o.start(t + i * 0.28); o.stop(t + i * 0.28 + 0.65)
  }
}
/** A system notification, for when the student is in another app. Only where the browser allows it. */
function notify(text: string) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return
  const opts = { body: text, icon: 'icon-192.png', tag: 'dearivy-break', renotify: true, vibrate: [200, 100, 200] } as NotificationOptions
  const plain = () => { try { new Notification('DearIvy', opts) } catch { /* not allowed here */ } }
  if (!navigator.serviceWorker) return plain()
  navigator.serviceWorker.getRegistration().then((r) => { if (r) return r.showNotification('DearIvy', opts); plain() }).catch(plain)
}

const WARN_S = 30

/**
 * The timer, sized to fill a landscape screen. With a live link it follows the laptop's timer: start, pause, reset
 * and breaks. Leaving the page during focus resets the interval on both. During a break the phone is free to use,
 * and it chimes and buzzes 30 seconds before focus starts again.
 */
function PhoneTimer({ pair, onExit, onPairAgain, onLaptopGone, onRemember }: {
  pair: PairPayload; onExit: () => void; onPairAgain: () => void
  onLaptopGone: (why: 'gone' | 'unpaired' | 'ended' | 'silent' | 'left') => void; onRemember: (key: string) => void
}) {
  const code = encodePair(pair)
  const ch = pair.channel
  // A code this phone already walked away from opens on the reset notice instead of carrying on.
  const [lost, setLost] = useState<number | null>(() => (pair.phase === 'focus' ? loadLeft(code)?.lost ?? null : null))
  const [view, setView] = useState<View>(() => {
    const live = pair.end > Date.now()
    const left = live ? Math.ceil((pair.end - Date.now()) / 1000) : pair.seconds
    // Without a link (an older code) the phone counts down by itself; with one it waits for the laptop to start.
    const running = lost === null && (live || !ch)
    return { phase: pair.phase === 'focus' ? 'focus' : 'short', running, end: Date.now() + left * 1000, left, total: left, label: pair.label }
  })
  const [now, setNow] = useState(Date.now())
  // Rounded the same way as the laptop, so both show the same second.
  const remaining = view.running ? Math.max(0, Math.round((view.end - now) / 1000)) : Math.round(view.left)
  const onBreak = view.phase !== 'focus'

  // Redraw only when the shown second changes (and not at all while paused), instead of four times a second.
  useEffect(() => {
    if (!view.running) return
    let id = 0
    const tick = () => {
      const t = Date.now()
      setNow(t)
      const left = view.end - t // the shown number rounds, so it changes as `left` passes each half second
      const wait = (((left - 500) % 1000) + 1000) % 1000
      id = window.setTimeout(tick, wait + 5)
    }
    tick()
    return () => window.clearTimeout(id)
  }, [view.running, view.end])

  const goneRef = useRef(onLaptopGone)
  goneRef.current = onLaptopGone
  const rememberRef = useRef(onRemember)
  rememberRef.current = onRemember
  // Follow the laptop. The relay takes a second or two, so the phone uses the laptop's end time rather than the
  // time left on arrival. Phone clocks are normally set by the network and agree to well under a second; a few
  // clock checks (like NTP) catch one that is off, and its offset is used only when it is bigger than the checks'
  // own uncertainty. Until a state arrives the phone shows the code's own time.
  useEffect(() => {
    if (!ch) return
    let offset = 0 // laptop clock minus phone clock
    let best = Infinity // round trip of the most precise check so far
    let last: LinkState | null = null
    let answered = false
    let heardAt = Date.now()
    const apply = (s: LinkState) => {
      const prev = last
      last = s
      // When the laptop's alarm rings (a break starts or ends, or a fresh focus interval starts), the phone only
      // vibrates, so the two devices don't ring over each other.
      if (prev && prev !== s && s.alarm && s.alarm !== 'Off') {
        const fresh = s.phase === 'focus' && s.running && !prev.running && s.leftMs >= s.total * 1000 - 3000
        if (prev.phase !== s.phase || fresh) navigator.vibrate?.([300, 150, 300])
      }
      answered = true
      heardAt = Date.now()
      const end = s.running && s.endsAt ? s.endsAt - offset : Date.now() + s.leftMs
      setView({ phase: s.phase, running: s.running && s.leftMs > 0, end, left: s.leftMs / 1000, total: s.total, label: s.label, mode: s.mode, guard: phoneGuardOn(s) })
      if (s.running) { setLost(null); saveLeft(null) }
      else if (s.reset != null) setLost(s.reset) // the laptop reset focus because this phone was away
      else { setLost(null); saveLeft(null) } // the notice was answered on the laptop
    }
    markUsed(ch)
    try { sessionStorage.setItem(ACTIVE_KEY, ch) } catch { /* storage blocked */ }
    const stop = listenLink(ch, {
      state: apply,
      event: (e) => { if (e === 'gone' || e === 'unpaired' || e === 'ended' || e === 'left') { saveLeft(null); goneRef.current(e) } },
      remember: (key) => { rememberRef.current(key); sendRemembered(ch, phoneName()) },
      pong: (sent, laptop) => {
        const now = Date.now(), rtt = now - sent
        if (rtt < 0 || rtt >= best) return
        best = rtt
        const measured = laptop - (sent + now) / 2
        offset = Math.abs(measured) > rtt / 2 ? measured : 0
        if (last) apply(last)
      },
    })
    sendLink(ch, 'hello')
    // Said again until the laptop answers, in case the first one was lost on a slow connection.
    const hellos = [3000, 7000].map((d) => window.setTimeout(() => { if (!answered) sendLink(ch, 'hello') }, d))
    const pings = [0, 1500, 4000, 9000].map((d) => window.setTimeout(() => sendPing(ch), d))
    // Heartbeat the other way: while the timer is on screen the phone pings every 20 s, so the laptop can tell a
    // phone that vanished without a word (browser closed, battery died, no signal) from one that is still here.
    const beat = window.setInterval(() => { if (!document.hidden) sendPing(ch) }, HEARTBEAT_MS)
    // No answer at all means the laptop has moved on to a new code (or closed): back to the scanner. Once paired,
    // the laptop's state arrives at least every 20 s; a minute without it means its page was closed.
    // Either way the phone says so, in case the laptop is still there and thinks it is paired.
    const silent = window.setTimeout(() => { if (!answered) { sendLink(ch, 'unpair'); goneRef.current('silent') } }, 15_000)
    // A phone freezes pages it isn't showing, so coming back starts the minute again.
    const onShow = () => { if (!document.hidden) heardAt = Date.now() }
    document.addEventListener('visibilitychange', onShow)
    const watchdog = window.setInterval(() => {
      if (answered && Date.now() - heardAt > LAPTOP_SILENT_MS && !document.hidden) { saveLeft(null); sendLink(ch, 'unpair'); goneRef.current('gone') }
    }, 5000)
    return () => {
      try { if (sessionStorage.getItem(ACTIVE_KEY) === ch) sessionStorage.removeItem(ACTIVE_KEY) } catch { /* storage blocked */ }
      pings.forEach(window.clearTimeout)
      hellos.forEach(window.clearTimeout)
      window.clearInterval(beat)
      window.clearTimeout(silent)
      window.clearInterval(watchdog)
      document.removeEventListener('visibilitychange', onShow)
      stop()
    }
  }, [ch])

  // Keep the screen on for as long as the timer is open, so the phone can't lock itself and count as leaving.
  const { awake, mode: awakeMode, keepAwake } = useKeepAwake()
  const [lockAware, setLockAware] = useState(false)
  // One tap to start: it gives the browser the gesture it wants for the wake lock, sound and full screen.
  const [tapped, setTapped] = useState(false)
  // If the lock is lost later (after a lock screen, say) and can't be taken back without a tap, ask for one again.
  const wasAwake = useRef(false)
  useEffect(() => {
    if (wasAwake.current && !awake) {
      const t = window.setTimeout(() => setTapped(false), 800)
      return () => window.clearTimeout(t)
    }
    wasAwake.current = awake
  }, [awake])
  const startTap = () => {
    setTapped(true)
    void keepAwake()
    if (canTellLock && !lockAware) void allowLockDetection().then(setLockAware) // same tap: Android asks once about locking
    unlockAudio()
    goFullscreen()
  }
  const awakeGate = !awake && !tapped ? (
    <button className="awake-gate" onClick={startTap}>
      <IvyMark size={40} />
      <b className="display">Tap to start</b>
      <span>This keeps your screen on, so your phone can’t lock itself and count as leaving.</span>
      {homeScreenTip && <span className="gate-tip">For full screen, add DearIvy to your Home Screen (Share, then Add to Home Screen) and pair from there.</span>}
    </button>
  ) : !awake ? (
    <span className="pt-awake" role="status">{awakeMode === 'video'
      ? 'This browser may still let the screen turn off. Set Auto-Lock to Never while you study.'
      : 'This browser can’t keep the screen on. Set Auto-Lock to Never (or turn off Low Power Mode) while you study.'}</span>
  ) : null
  // Try for landscape (Android allows the lock in full screen; iPhone shows a rotate hint).
  useEffect(() => {
    goFullscreen()
    return () => { if (document.fullscreenElement) void document.exitFullscreen().catch(() => {}) }
  }, [])

  // Focus guard: leaving during a running focus interval throws away the unfinished part and stops the timer,
  // unless the Focus guard is turned off in the laptop's settings.
  const guardOff = view.guard === false
  const focusRunning = !onBreak && view.running && remaining > 0
  const spent = () => (view.running ? view.total - Math.max(0, Math.ceil((view.end - Date.now()) / 1000)) : 0)
  usePhoneGuard(focusRunning && !guardOff, {
    leave: () => {
      const gone = spent()
      setLost(gone)
      setView((v) => ({ ...v, running: false, left: v.total }))
      saveLeft({ code, lost: gone })
      sendLink(ch, 'reset')
      navigator.vibrate?.([60, 80, 60])
    },
    away: () => {},
    close: () => saveLeft({ code, lost: spent() }),
    stay: () => saveLeft(null),
  })

  // Screen lock: where the browser can tell a lock from a switch, a lock doesn't count. It needs permission once.
  useEffect(() => { void startIfAllowed().then(setLockAware) }, [])
  useEffect(() => onLock(() => sendLink(ch, 'locked')), [ch])

  // Tell the laptop whenever this page is hidden or shown, in focus and in breaks alike, so it can't count focus
  // while the timer isn't on screen. A beacon is used on the way out, since the page may be frozen right after.
  useEffect(() => {
    if (!ch) return
    const onVisibility = () => sendLink(ch, document.hidden ? 'away' : 'back', document.hidden)
    const onPageHide = () => sendLink(ch, 'away', true)
    const onPageShow = (e: PageTransitionEvent) => { if (e.persisted) sendLink(ch, 'back') }
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('pagehide', onPageHide)
    window.addEventListener('pageshow', onPageShow)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pagehide', onPageHide)
      window.removeEventListener('pageshow', onPageShow)
    }
  }, [ch])

  // Break: 30 s before focus, chime, buzz and show a note (and a notification if the phone is in another app).
  const [warned, setWarned] = useState<number | null>(null) // the end time of the break already warned about
  const [alertsOn, setAlertsOn] = useState(() => 'Notification' in window && Notification.permission === 'granted')
  const breakEnd = onBreak && view.running ? view.end : null
  useEffect(() => {
    if (breakEnd === null || warned === breakEnd) return
    const fire = () => {
      setWarned(breakEnd)
      navigator.vibrate?.([200, 100, 200, 100, 400])
      chime()
      if (document.hidden) notify('Focus starts again in 30 seconds. Back to DearIvy.')
    }
    const wait = breakEnd - WARN_S * 1000 - Date.now()
    if (wait <= 0) { if (breakEnd - Date.now() > 0) fire(); return }
    const t = window.setTimeout(fire, wait)
    return () => window.clearTimeout(t)
  }, [breakEnd, warned])
  const turnOnAlerts = () => {
    unlockAudio()
    setAlertsOn(true)
    if ('Notification' in window && Notification.permission === 'default') void Notification.requestPermission().catch(() => {})
  }
  const soon = onBreak && view.running && remaining <= WARN_S && remaining > 0

  const restart = () => {
    saveLeft(null); setLost(null); unlockAudio()
    setView((v) => ({ ...v, running: true, end: Date.now() + v.total * 1000 }))
    sendLink(ch, 'restart')
  }
  const endSession = () => { saveLeft(null); sendLink(ch, 'end'); onExit() }
  const pairAgain = () => { saveLeft(null); sendLink(ch, 'unpair'); onPairAgain() }

  // Lecture and Review have no timer: the phone just holds a focus screen, and leaving it puts the laptop on hold.
  if (ch && !view.running && lost === null && (view.mode === 'lecture' || view.mode === 'review' || view.mode === 'ivy')) {
    const free = view.mode === 'ivy'
    return (
      <main className="phone-timer phone-hold" onPointerDown={unlockAudio}>
        <button className="pt-pair" onClick={pairAgain}>Pair again</button>
        {awakeGate}
        {canTellLock && !lockAware && <button className="pt-lockok" onClick={() => void allowLockDetection().then(setLockAware)}>Allow locking the phone</button>}
        <span className="pt-phase">{free ? 'Ivy mode' : view.mode === 'lecture' ? 'Lecture mode' : 'Review mode'}</span>
        <IvyMark size={44} mood={free ? 'welcome' : 'playful'} />
        <span className="pt-hold display">{free ? 'Phone free' : 'You gotta lock in'}</span>
        <span className="pt-break">{free
          ? 'Ivy mode doesn’t need your phone. It’s yours until you go back to Focus, Lecture or Review.'
          : 'Keep this screen open and put the phone down. Leaving it puts your study on the laptop on hold.'}</span>
        <div className="rotate-hint" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="44" height="44" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><rect x="7" y="3" width="10" height="18" rx="2" /><path d="M20 15a8 8 0 0 1-5 5.5M19 19l1-4 -4 .5" /></svg>
          <span>Turn your phone sideways</span>
        </div>
      </main>
    )
  }

  const progress = 1 - remaining / view.total
  const phaseName = remaining === 0 && !ch ? 'Done' : onBreak ? (view.phase === 'long' ? 'Long break' : 'Break') : view.running ? 'Focus' : 'Focus · paused'
  return (
    <>
    <main className={`phone-timer ${remaining === 0 && !ch ? 'done' : ''} ${onBreak ? 'on-break' : ''} ${soon ? 'soon' : ''}`} onPointerDown={unlockAudio}>
      <button className="pt-pair" onClick={pairAgain}>Pair again</button>
      {awakeGate}
      {canTellLock && !lockAware && <button className="pt-lockok" onClick={() => void allowLockDetection().then(setLockAware)}>Allow locking the phone</button>}
      <span className="pt-phase">{phaseName}</span>
      <span className="pt-time display">{fmt(remaining)}</span>
      <span className="pt-bar" aria-hidden="true"><i style={{ transform: `scaleX(${progress})` }} /></span>
      {onBreak && (
        <span className="pt-break">
          {soon ? <b>Focus starts in {remaining} s. Put the phone down.</b>
            : <>You’re free to use your phone. I’ll alert you 30 s before focus starts.</>}
          {!alertsOn && !soon && <button className="btn btn-ghost sm" onClick={turnOnAlerts}>Turn on alert</button>}
        </span>
      )}
      {!onBreak && !view.running && lost === null && ch && <span className="pt-break">Start the timer on your laptop. This screen follows it.</span>}
      {!onBreak && view.running && guardOff && <span className="pt-break">Focus guard is off, so leaving this screen won’t reset the timer.</span>}
      <div className="rotate-hint" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="44" height="44" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><rect x="7" y="3" width="10" height="18" rx="2" /><path d="M20 15a8 8 0 0 1-5 5.5M19 19l1-4 -4 .5" /></svg>
        <span>Turn your phone sideways</span>
      </div>
    </main>
    {lost !== null && (
      <ResetNotice className="phone-reset" lostSeconds={lost} onRestart={restart} onEnd={endSession}
        kept="The unfinished interval was cleared, so it starts again from the top." />
    )}
    </>
  )
}
