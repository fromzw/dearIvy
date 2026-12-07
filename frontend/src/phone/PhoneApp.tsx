import { useCallback, useEffect, useState } from 'react'
import { Splash } from '../components/Splash'
import { ChromeBackdrop } from '../components/ChromeBackdrop'
import { IvyMark } from '../components/IvyMark'
import { fmt } from '../components/TimerRing'
import { decodePair, type PairPayload } from './pairing'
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

/** The timer, sized to fill a landscape screen. Leaving the app during focus restarts the interval. */
function PhoneTimer({ pair, onExit }: { pair: PairPayload; onExit: () => void }) {
  const [end, setEnd] = useState(() => (pair.end > Date.now() ? pair.end : Date.now() + pair.seconds * 1000))
  const length = pair.end > Date.now() ? Math.ceil((pair.end - Date.now()) / 1000) : pair.seconds
  const [now, setNow] = useState(Date.now())
  const [reset, setReset] = useState(false)
  const remaining = Math.max(0, Math.ceil((end - now) / 1000))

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

  // Focus guard: leaving the app during a focus interval starts it again.
  useEffect(() => {
    if (pair.phase !== 'focus') return
    const onHide = () => {
      if (document.visibilityState === 'hidden' && end > Date.now()) {
        setEnd(Date.now() + length * 1000)
        setReset(true)
      }
    }
    document.addEventListener('visibilitychange', onHide)
    return () => document.removeEventListener('visibilitychange', onHide)
  }, [pair.phase, end, length])
  useEffect(() => {
    if (!reset) return
    const t = window.setTimeout(() => setReset(false), 3500)
    return () => window.clearTimeout(t)
  }, [reset])

  const progress = 1 - remaining / length
  return (
    <main className={`phone-timer ${remaining === 0 ? 'done' : ''}`} onDoubleClick={onExit}>
      <span className="pt-phase">{remaining === 0 ? 'Done' : pair.phase === 'focus' ? 'Focus' : 'Break'}</span>
      <span className="pt-time display">{fmt(remaining)}</span>
      <span className="pt-bar" aria-hidden="true"><i style={{ transform: `scaleX(${progress})` }} /></span>
      {reset && <span className="pt-note">You left the app, so the interval started again.</span>}
      <div className="rotate-hint" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="44" height="44" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><rect x="7" y="3" width="10" height="18" rx="2" /><path d="M20 15a8 8 0 0 1-5 5.5M19 19l1-4 -4 .5" /></svg>
        <span>Turn your phone sideways</span>
      </div>
    </main>
  )
}
