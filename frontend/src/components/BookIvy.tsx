/**
 * DearIvy's mark: an open book with an ivy sprout growing from its spine. The same shapes make the
 * app icon. With `animate`, the book opens, then the stem grows and the leaves unfurl one by one.
 */
export function BookIvy({ size = 140, animate = false }: { size?: number; animate?: boolean }) {
  return (
    <svg className={`book-ivy ${animate ? 'animate' : ''}`} viewBox="0 0 120 120" width={size} height={size} aria-hidden="true"
      fill="none" strokeLinecap="round" strokeLinejoin="round">
      <g className="bi-book">
        <path className="bi-page bi-left" d="M60 64 Q40 51 15 55 V85 Q40 81 60 93 Z" />
        <path className="bi-page bi-right" d="M60 64 Q80 51 105 55 V85 Q80 81 60 93 Z" />
        <path className="bi-line bi-left" d="M24 63 Q40 61 52 68" />
        <path className="bi-line bi-right" d="M96 63 Q80 61 68 68" />
      </g>
      <path className="bi-stem" pathLength={1} d="M60 66 C60 54 55 46 59 36 C62 28 66 24 66 16" />
      <path className="bi-leaf l1" d="M59 50 C52 52 44 48 41 40 C49 38 56 42 59 50 Z" />
      <path className="bi-leaf l2" d="M62 36 C69 37 76 32 78 24 C70 23 64 28 62 36 Z" />
      <path className="bi-leaf l3" d="M66 17 C61 13 61 6 66 2 C70 6 70 13 66 17 Z" />
    </svg>
  )
}
