/**
 * Animated backgrounds: soft blobs drifting very slowly under a heavy blur, with a reflection band,
 * a slow sheen and fine grain. Chrome is liquid metal; Aurora and Sunset use the same structure with
 * their own colours. The blur layer leans gently away from the pointer (--mx, --my set by App).
 * Purely decorative, so it is hidden from screen readers and stops under reduced motion.
 */
export function ChromeBackdrop({ variant = 'chrome' }: { variant?: 'chrome' | 'aurora' | 'sunset' }) {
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
