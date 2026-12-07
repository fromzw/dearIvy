/**
 * Blurry chrome gradient: soft metallic blobs (silver, pearl and a hint of the theme colour)
 * drifting very slowly under a heavy blur, with a faint sheen sweeping across.
 * Purely decorative, so it is hidden from screen readers and stops under reduced motion.
 */
export function ChromeBackdrop() {
  return (
    <div className="chrome" aria-hidden="true">
      <span className="blob b1" />
      <span className="blob b2" />
      <span className="blob b3" />
      <span className="blob b4" />
      <span className="blob b5" />
      <span className="sheen" />
      <span className="grain" />
    </div>
  )
}
