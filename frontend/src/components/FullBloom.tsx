import { FULL_BLOOM_MARKUP } from './fullBloomMarkup'

/**
 * DearIvy's mark, "Your mind, in full bloom": the focus-timer ring closes into a full circle while
 * an ivy vine weaves round it, over and under, unfurling leaves as it goes, and a sprout rises in
 * the middle. The same drawing (without motion) is the app icon. With `animate`, it plays once.
 */
export function FullBloom({ size = 180, animate = false }: { size?: number; animate?: boolean }) {
  return (
    <svg
      className={`full-bloom ${animate ? 'animate' : ''}`}
      viewBox="40 40 432 432"
      width={size}
      height={size}
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: FULL_BLOOM_MARKUP }}
    />
  )
}
