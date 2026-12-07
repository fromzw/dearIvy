export function SproutMark({ size = 190 }: { size?: number }) {
  return (
    <svg className="sprout-mark" width={size} height={size} viewBox="0 0 40 40" fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <g className="sm-shrink">
        <circle className="sm-track" cx="20" cy="20" r="14.6" />
        <circle className="sm-ring" cx="20" cy="20" r="14.6" pathLength={1} transform="rotate(-90 20 20)" />
        <circle className="sm-pulse" cx="20" cy="20" r="14.6" />
      </g>
      <g className="sm-sway">
        <g transform="translate(6.6 4.7)" stroke="currentColor" strokeWidth="2.6">
          <path className="sm-draw sm-stem" pathLength={1} d="M9 29.5c1.5-5 1-9.5 3.5-14S19 8 22.5 3" />
          <path className="sm-draw sm-leaf sm-l1" pathLength={1} d="M10.6 21.2c-2.6.6-5.2-.4-6.4-2.8 2.4-1.5 5.4-.9 6.4 2.8z" />
          <path className="sm-draw sm-leaf sm-l2" pathLength={1} d="M12.9 14.6c1.2-3 4.4-4.6 7.6-3.8-1 3.1-4.2 4.8-7.6 3.8z" />
          <path className="sm-draw sm-leaf sm-l3" pathLength={1} d="M19.7 7.2c-2.4-1.3-3.3-4-2.2-6.2 2.4.9 3.3 3.6 2.2 6.2z" />
        </g>
      </g>
    </svg>)
}
