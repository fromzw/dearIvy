import { FULL_BLOOM_MARKUP } from './fullBloomMarkup'

/**
 * DearIvy's mark, "Your mind, in full bloom": a bold mint focus-timer ring fills almost all the way
 * round while a fine cream ivy vine winds over and under it, and a cream leaf unfurls in the gap at
 * the top, then keeps gently swaying. The same drawing (without motion) is the app icon.
 */
export function FullBloom({ size = 150, animate = false }: { size?: number; animate?: boolean }) {
  return (
    <svg
      className={`full-bloom ${animate ? 'animate' : ''}`}
      viewBox="116 92 280 280"
      width={size}
      height={size}
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: FULL_BLOOM_MARKUP }}
    />
  )
}
