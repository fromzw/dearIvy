/**
 * Animated backgrounds: soft blobs drifting very slowly under a heavy blur, with a reflection band,
 * a slow sheen and fine grain. Chrome is liquid metal; Aurora and Sunset use the same structure with
 * their own colours. The blur layer leans gently away from the pointer (--mx, --my set by App).
 * Purely decorative, so it is hidden from screen readers and stops under reduced motion.
 */
import { useEffect, useRef } from 'react'
import { levels } from '../audio/engine'
import { beatLevels } from '../lib/beat'
import type { PowerLevel } from '../lib/power'
import type { Overlay, Variant } from '../prefs'

export function ChromeBackdrop({ variant = 'chrome' }: { variant?: Variant }) {
  return (
    <div className={`chrome v-${variant}`} aria-hidden="true">
      <div className="chrome-blur">
        <span className="blob b1" />
        <span className="blob b2" />
        <span className="blob b3" />
        <span className="blob b4" />
        <span className="blob b5" />
        <span className="band" />
      </div>
      <span className="sheen" />
      <span className="grain" />
    </div>
  )
}

/** The student's own picture, softened by their blur and dim settings so text stays readable. */
export function CustomBackdrop({ src, dim, blur }: { src: string; dim: number; blur: number }) {
  return (
    <div className="custom-bg" aria-hidden="true">
      <div className="custom-img" style={{ backgroundImage: `url("${src}")`, filter: `blur(${blur}px)`, inset: -blur * 2 }} />
      <div className="custom-dim" style={{ background: `rgba(8, 10, 12, ${dim / 100})` }} />
    </div>
  )
}

/** Light drifting over any focus background: soft bokeh, twinkles, or slow waves. Decorative only. */
export function BackdropOverlay({ kind, power = 'full' }: { kind: Overlay; power?: PowerLevel }) {
  if (kind === 'None') return null
  if (kind === 'Pulse') return <MusicPulse power={power} />
  const n = kind === 'Waves' ? 3 : 28
  return (
    <div className={`bg-overlay ov-${kind.toLowerCase()}`} aria-hidden="true">
      {Array.from({ length: n }, (_, i) => {
        const r = (k: number) => { const x = Math.sin((i + 1) * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x) }
        const style = kind === 'Waves' ? { ['--i' as string]: i } : {
          ['--x' as string]: `${(r(1) * 100).toFixed(1)}%`, ['--y' as string]: `${(r(2) * 100).toFixed(1)}%`,
          ['--s' as string]: `${Math.round(40 + r(3) * 120)}px`, ['--b' as string]: `${Math.round(2 + r(4) * 8)}px`,
          ['--d' as string]: `${Math.round(4 + r(5) * 6)}s`,
          ['--delay' as string]: `-${(r(6) * 30).toFixed(1)}s`, ['--dx' as string]: `${Math.round((r(7) - 0.5) * 120)}px`,
        }
        return <span key={i} style={style} />
      })}
    </div>
  )
}

const BARS = 32
// Updates a second for the Pulse light, with music playing and without, at each battery level.
const PULSE_FPS: Record<PowerLevel, { live: number; idle: number }> = {
  full: { live: 0, idle: 0 }, // 0: every frame the screen draws
  light: { live: 30, idle: 10 },
  saver: { live: 20, idle: 2 },
}

/**
 * Light that moves with the music: a glow that swells on the beat and a row of soft light bars
 * along the bottom that follow the frequencies. With nothing playing it breathes slowly.
 * It measures DearIvy's own music. Spotify's audio can't be measured, so for Spotify songs it
 * follows a beat clock at the song's tempo instead (lib/beat.ts).
 * To save battery it updates less often on phones (and less again with nothing playing), and on Battery saver
 * it barely moves until music plays.
 */
function MusicPulse({ power }: { power: PowerLevel }) {
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = root.current
    if (!el) return
    const bars = Array.from(el.querySelectorAll<HTMLElement>('.pulse-bar'))
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const pace = PULSE_FPS[power]
    let raf = 0, timer = 0, bass = 0
    const frame = (now: number) => {
      const lv = still ? null : levels() ?? beatLevels(now)
      const idle = 0.12 + Math.sin(now / 1600) * 0.06
      bass += ((lv ? lv.bass : idle) - bass) * (lv && pace.live ? Math.min(1, 0.35 * 60 / pace.live) : 0.35)
      el.style.setProperty('--beat', bass.toFixed(3))
      el.style.setProperty('--shine', (lv ? lv.high : 0.05).toFixed(3))
      el.classList.toggle('live', !!lv)
      bars.forEach((b, i) => {
        const v = lv ? lv.bands[Math.floor((i / BARS) * lv.bands.length)] / 255 : 0.08 + Math.sin(now / 900 + i * 0.5) * 0.04
        b.style.transform = `scaleY(${Math.max(0.04, v).toFixed(3)})`
      })
      const fps = lv ? pace.live : pace.idle
      if (fps) timer = window.setTimeout(() => frame(performance.now()), 1000 / fps)
      else raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => { cancelAnimationFrame(raf); window.clearTimeout(timer) }
  }, [power])
  return (
    <div className="bg-overlay ov-pulse" ref={root} aria-hidden="true">
      <span className="pulse-glow" />
      <div className="pulse-bars">{Array.from({ length: BARS }, (_, i) => <i key={i} className="pulse-bar" />)}</div>
    </div>
  )
}
