/**
 * Blurry chrome gradient: soft liquid-metal blobs (silver, pearl, a cool steel blue and a hint of
 * the theme colour) drifting very slowly under a heavy blur, with a slow iridescent sheen and fine grain.
 * Purely decorative, so it is hidden from screen readers and stops under reduced motion.
 */
export function ChromeBackdrop() {
  return (
    <div className="chrome" aria-hidden="true">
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
