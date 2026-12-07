/**
 * Animated backgrounds: soft blobs drifting very slowly under a heavy blur, with a reflection band,
 * a slow sheen and fine grain. Chrome is liquid metal; Aurora and Sunset use the same structure with
 * their own colours. The blur layer leans gently away from the pointer (--mx, --my set by App).
 * Purely decorative, so it is hidden from screen readers and stops under reduced motion.
 */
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
export function BackdropOverlay({ kind }: { kind: Overlay }) {
  if (kind === 'None') return null
  const n = kind === 'Waves' ? 3 : kind === 'Bokeh' ? 14 : 28
  return (
    <div className={`overlay ov-${kind.toLowerCase()}`} aria-hidden="true">
      {Array.from({ length: n }, (_, i) => {
        const r = (k: number) => { const x = Math.sin((i + 1) * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x) }
        const style = kind === 'Waves' ? { ['--i' as string]: i } : {
          ['--x' as string]: `${(r(1) * 100).toFixed(1)}%`, ['--y' as string]: `${(r(2) * 100).toFixed(1)}%`,
          ['--s' as string]: `${Math.round(40 + r(3) * 120)}px`, ['--b' as string]: `${Math.round(2 + r(4) * 8)}px`,
          ['--d' as string]: `${Math.round((kind === 'Bokeh' ? 22 : 4) + r(5) * (kind === 'Bokeh' ? 30 : 6))}s`,
          ['--delay' as string]: `-${(r(6) * 30).toFixed(1)}s`, ['--dx' as string]: `${Math.round((r(7) - 0.5) * 120)}px`,
        }
        return <span key={i} style={style} />
      })}
    </div>
  )
}
