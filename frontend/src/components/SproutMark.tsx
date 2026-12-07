/**
 * The DearIvy splash mark: a focus-timer ring sweeps all the way round, then the top-bar sprout
 * grows inside it (stem first, then its three leaves) and blooms with a small flower at the tip,
 * then keeps swaying gently.
 */
export function SproutMark({ size = 170 }: { size?: number }) {
  const petals = [0, 72, 144, 216, 288]
  return (
    <svg className="sprout-mark" width={size} height={size} viewBox="0 0 32 32" fill="none"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle className="sm-track" cx="16" cy="16" r="14.6" />
      <circle className="sm-ring" cx="16" cy="16" r="14.6" pathLength={1} transform="rotate(-90 16 16)" />
      <circle className="sm-pulse" cx="16" cy="16" r="14.6" />
      <g transform="translate(16 16.6) scale(0.68) translate(-13.5 -15.5)">
        <g className="sm-sway" stroke="currentColor" strokeWidth="2.6">
          <path className="sm-draw sm-stem" pathLength={1} d="M9 29.5c1.5-5 1-9.5 3.5-14S19 8 22.5 3" />
          <path className="sm-draw sm-leaf sm-l1" pathLength={1} d="M10.6 21.2c-2.6.6-5.2-.4-6.4-2.8 2.4-1.5 5.4-.9 6.4 2.8z" />
          <path className="sm-draw sm-leaf sm-l2" pathLength={1} d="M12.9 14.6c1.2-3 4.4-4.6 7.6-3.8-1 3.1-4.2 4.8-7.6 3.8z" />
          <path className="sm-draw sm-leaf sm-l3" pathLength={1} d="M19.7 7.2c-2.4-1.3-3.3-4-2.2-6.2 2.4.9 3.3 3.6 2.2 6.2z" />
          <g className="sm-bloom" stroke="none">
            {petals.map((a) => <circle key={a} cx={22.5 + 2.1 * Math.cos((a - 90) * Math.PI / 180)} cy={3 + 2.1 * Math.sin((a - 90) * Math.PI / 180)} r="1.65" className="sm-petal" />)}
            <circle cx="22.5" cy="3" r="1.2" className="sm-core" />
          </g>
        </g>
      </g>
    </svg>
  )
}
