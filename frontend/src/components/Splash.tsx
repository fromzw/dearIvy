import { useEffect, useState } from 'react'
import { BookIvy } from './BookIvy'

/**
 * Opening splash: the book opens and the ivy grows out of it, the wordmark settles, then the whole
 * screen lifts away. Click or press any key to skip. Under reduced motion it shows briefly and fades.
 */
export function Splash({ onDone }: { onDone: () => void }) {
  const [leaving, setLeaving] = useState(false)
  useEffect(() => {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const t1 = window.setTimeout(() => setLeaving(true), still ? 700 : 3000)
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
        <BookIvy size={150} animate />
        <h1 className="display splash-word">DearIvy</h1>
        <p className="splash-tag">Small roots, watered daily.</p>
      </div>
      <span className="splash-skip">{matchMedia('(pointer: coarse)').matches ? 'Tap to skip' : 'Click to skip'}</span>
    </div>
  )
}
