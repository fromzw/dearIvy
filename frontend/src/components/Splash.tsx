import { useEffect } from 'react'
import { SproutMark } from './SproutMark'

/**
 * Opening splash: a timer ring sweeps round, then the DearIvy sprout grows inside it and blooms,
 * the wordmark and tagline settle right under it, then it cuts to the app. Click or press any key to skip. Under reduced motion it shows briefly and fades.
 */
export function Splash({ onDone }: { onDone: () => void }) {
  // Let the whole animation play (ring, ivy, name, tagline), hold a beat, then cut straight to the app.
  useEffect(() => {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const t = window.setTimeout(onDone, still ? 900 : 4600)
    window.addEventListener('keydown', onDone)
    return () => { window.clearTimeout(t); window.removeEventListener('keydown', onDone) }
  }, [onDone])

  return (
    <div className="splash" onClick={onDone} role="presentation">
      <div className="splash-glow" />
      <div className="splash-mark">
        <SproutMark size={170} />
        <h1 className="display splash-word">DearIvy</h1>
        <p className="splash-tag">Your mind, in full bloom.</p>
      </div>
      <span className="splash-skip">{matchMedia('(pointer: coarse)').matches ? 'Tap to skip' : 'Click to skip'}</span>
    </div>
  )
}
