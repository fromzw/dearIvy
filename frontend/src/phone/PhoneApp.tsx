import { useCallback, useEffect, useRef, useState } from 'react'
import { Splash } from '../components/Splash'
import { ChromeBackdrop } from '../components/ChromeBackdrop'
import { IvyMark } from '../components/IvyMark'
import { fmt } from '../components/TimerRing'
import { decodePair, encodePair, type PairPayload } from './pairing'
import { ResetNotice } from '../components/ResetNotice'
import { sendLink } from './link'
import { QrScanner } from './QrScanner'
import { applyFont } from '../fonts'
import { loadPrefs } from '../prefs'

applyFont(loadPrefs().font)

const query = new URLSearchParams(location.search)
const noSplash = query.has('nosplash')
// ?pair=<code text> opens straight on the timer, for demos and tests.
const startPair = query.get('pair')

/** Phone companion: splash, scan the laptop's QR code, then a landscape timer and nothing else. */
export default function PhoneApp() {
  const [splash, setSplash] = useState(!noSplash && !startPair) // a scanned link goes straight to the timer
  const endSplash = useCallback(() => setSplash(false), [])
  const [pair, setPair] = useState<PairPayload | null>(() => (startPair ? decodePair(startPair) : null))

  const onCode = useCallback((text: string) => {
    const p = decodePair(text)
    if (!p) return
    navigator.vibrate?.(40)
    setPair(p)
  }, [])

  return (
    <div className="phone-app">
      <div className="app bg-chrome phone-bg"><ChromeBackdrop variant="chrome" /></div>
      {pair ? <PhoneTimer pair={pair} onExit={() => setPair(null)} /> : (
        <main className="pair-screen">
          <span className="brand display"><IvyMark size={22} /> DearIvy</span>
          <h1 className="display">Scan to focus</h1>
          <p className="pair-sub">On your laptop, open the menu and choose <b>Phone focus mode</b>, then point your camera at the code.</p>
          <QrScanner onCode={onCode} />
        </main>
      )}
      {splash && <Splash onDone={endSplash} />}
    </div>
  )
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
    const fire = () => { window.clearTimeout(timer); leftAt = null; cb.current.leave() }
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

/** The timer, sized to fill a landscape screen. Leaving the page during focus resets the interval, as on the laptop. */
function PhoneTimer({ pair, onExit }: { pair: PairPayload; onExit: () => void }) {
  const code = encodePair(pair)
  const [length] = useState(() => (pair.end > Date.now() ? Math.ceil((pair.end - Date.now()) / 1000) : pair.seconds))
  // A code this phone already walked away from opens on the reset notice instead of carrying on.
  const [lost, setLost] = useState<number | null>(() => (pair.phase === 'focus' ? loadLeft(code)?.lost ?? null : null))
  const [end, setEnd] = useState<number | null>(() => (lost !== null ? null : Date.now() + length * 1000))
  const [now, setNow] = useState(Date.now())
  const remaining = end === null ? length : Math.max(0, Math.ceil((end - now) / 1000))

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 250)
    return () => window.clearInterval(id)
  }, [])

  // Keep the screen awake and try for landscape (Android allows the lock in full screen; iPhone shows a rotate hint).
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null
    const wl = (navigator as unknown as { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }).wakeLock
    wl?.request('screen').then((l) => { lock = l }).catch(() => {})
    const o = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }
    document.documentElement.requestFullscreen?.().then(() => o.lock?.('landscape')).catch(() => {})
    return () => { void lock?.release().catch(() => {}); if (document.fullscreenElement) void document.exitFullscreen().catch(() => {}) }
  }, [])

  // Focus guard: leaving during a running focus interval throws away the unfinished part and stops the timer.
  const running = end !== null && remaining > 0
  const spent = () => (end === null ? 0 : length - Math.max(0, Math.ceil((end - Date.now()) / 1000)))
  // Each step is also sent to the laptop, so its timer resets along with this one.
  const ch = pair.channel
  usePhoneGuard(pair.phase === 'focus' && running, {
    leave: () => {
      setLost(spent())
      setEnd(null)
      saveLeft({ code, lost: spent() })
      sendLink(ch, 'reset')
      navigator.vibrate?.([60, 80, 60])
    },
    away: (closing) => sendLink(ch, 'away', closing || document.hidden),
    close: () => saveLeft({ code, lost: spent() }),
    stay: () => { saveLeft(null); sendLink(ch, 'back') },
  })
  useEffect(() => { sendLink(ch, 'hello') }, [ch])

  const restart = () => { saveLeft(null); setLost(null); setEnd(Date.now() + length * 1000); sendLink(ch, 'restart') }
  const endSession = () => { saveLeft(null); sendLink(ch, 'end'); onExit() }

  const progress = 1 - remaining / length
  return (
    <>
    <main className={`phone-timer ${remaining === 0 ? 'done' : ''}`} onDoubleClick={endSession}>
      <span className="pt-phase">{remaining === 0 ? 'Done' : pair.phase === 'focus' ? 'Focus' : 'Break'}</span>
      <span className="pt-time display">{fmt(remaining)}</span>
      <span className="pt-bar" aria-hidden="true"><i style={{ transform: `scaleX(${progress})` }} /></span>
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
