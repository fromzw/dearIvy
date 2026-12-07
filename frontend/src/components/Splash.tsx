import { useEffect } from 'react'
import { BookIvy } from './BookIvy'

/**
 * Opening splash: the book opens and the ivy grows out of it, the wordmark settles, then it cuts
 * to the app. Click or press any key to skip. Under reduced motion it shows briefly and fades.
 */
export function Splash({ onDone }: { onDone: () => void }) {
  // Let the whole animation play (book, ivy, name, tagline), hold a beat, then cut straight to the app.
  useEffect(() => {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const t = window.setTimeout(onDone, still ? 900 : 3700)
    window.addEventListener('keydown', onDone)
    return () => { window.clearTimeout(t); window.removeEventListener('keydown', onDone) }
  }, [onDone])

  return (
    <div className="splash" onClick={onDone} role="presentation">
      <div className="splash-glow" />
      <div className="splash-mark">
        <BookIvy size={150} animate />
        <h1 className="display splash-word">DearIvy</h1>
        <p className="splash-tag">Every legend starts as a seed.</p>
      </div>
      <span className="splash-skip">{matchMedia('(pointer: coarse)').matches ? 'Tap to skip' : 'Click to skip'}</span>
    </div>
  )
}
