import { useEffect, useState } from 'react'

/**
 * Opening splash: the ivy sprig grows in line by line, the wordmark settles, then the whole
 * screen lifts away. Click or press any key to skip. Under reduced motion it shows briefly and fades.
 */
export function Splash({ onDone }: { onDone: () => void }) {
  const [leaving, setLeaving] = useState(false)
  useEffect(() => {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const t1 = window.setTimeout(() => setLeaving(true), still ? 700 : 2600)
    const skip = () => setLeaving(true)
    window.addEventListener('keydown', skip)
    return () => { window.clearTimeout(t1); window.removeEventListener('keydown', skip) }
  }, [])
  useEffect(() => {
    if (!leaving) return
    const t = window.setTimeout(onDone, 700)
    return () => window.clearTimeout(t)
  }, [leaving, onDone])

  return (
    <div className={`splash ${leaving ? 'leaving' : ''}`} onClick={() => setLeaving(true)} role="presentation">
      <div className="splash-glow" />
      <div className="splash-mark">
        <svg viewBox="0 0 32 32" width="120" height="120" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path pathLength={1} className="grow g0" d="M9 29.5c1.5-5 1-9.5 3.5-14S19 8 22.5 3" />
          <path pathLength={1} className="grow g1" d="M10.6 21.2c-2.6.6-5.2-.4-6.4-2.8 2.4-1.5 5.4-.9 6.4 2.8z" />
          <path pathLength={1} className="grow g2" d="M12.9 14.6c1.2-3 4.4-4.6 7.6-3.8-1 3.1-4.2 4.8-7.6 3.8z" />
          <path pathLength={1} className="grow g3" d="M19.7 7.2c-2.4-1.3-3.3-4-2.2-6.2 2.4.9 3.3 3.6 2.2 6.2z" />
        </svg>
        <h1 className="display splash-word">DearIvy</h1>
        <p className="splash-tag">Small roots, watered daily.</p>
      </div>
      <span className="splash-skip">{matchMedia('(pointer: coarse)').matches ? 'Tap to skip' : 'Click to skip'}</span>
    </div>
  )
}
