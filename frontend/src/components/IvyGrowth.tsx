import { useLayoutEffect, useRef, useState } from 'react'

/**
 * Ivy growing over the timer when a focus interval ends: two vines climb from the bottom of the clock
 * around both sides to the top, and leaves unfold along them. It plays once, then fades away.
 * The vines follow the clock's own outline: a circle round the ring clocks, an oval round the others.
 */
const STEPS = 64
const LEAVES = [0.1, 0.22, 0.34, 0.46, 0.58, 0.7, 0.82, 0.93] // where leaves sit along each vine (0 bottom, 1 top)
const LEAF = 'M0-1C-3 1-8-1-9-6-7-6-5-7-4-8-4-11-2-13 0-15 2-13 4-11 4-8 5-7 7-6 9-6 8-1 3 1 0-1Z' // a three-lobed ivy leaf, stalk at 0,0
const DRAW = 2.4 // seconds for a vine to reach the top

export function IvyGrowth({ round }: { round: boolean }) {
  const ref = useRef<SVGSVGElement>(null)
  const [box, setBox] = useState<{ w: number; h: number } | null>(null)
  useLayoutEffect(() => {
    const p = ref.current?.parentElement
    if (p) setBox({ w: p.offsetWidth, h: p.offsetHeight })
  }, [])
  const w = box?.w ?? 320, h = box?.h ?? 320
  const cx = w / 2, cy = h / 2
  // Round clocks: just outside the timer's ring. Others: just outside the clock's edge.
  const rx = round ? cx - 6 : cx + 10, ry = round ? cy - 6 : cy + 10
  const wave = Math.min(w, h) / 64
  const at = (side: number, t: number) => {
    const a = Math.PI / 2 + side * t * Math.PI * 0.97 // from the bottom, round one side, to just short of the top
    const k = 1 + (Math.sin(t * Math.PI * 7) * wave) / Math.min(rx, ry)
    return { x: cx + Math.cos(a) * rx * k, y: cy + Math.sin(a) * ry * k, out: Math.atan2(Math.sin(a) / ry, Math.cos(a) / rx) }
  }
  const scale = Math.max(0.8, Math.min(1.2, Math.min(w, h) / 300))

  return (
    <svg ref={ref} className="ivy-growth" width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      {box && ([1, -1] as const).map((side) => (
        <g key={side}>
          <path className="grow-vine" pathLength={1}
            d={'M' + Array.from({ length: STEPS + 1 }, (_, i) => { const p = at(side, i / STEPS); return `${p.x.toFixed(1)},${p.y.toFixed(1)}` }).join(' L')} />
          {LEAVES.map((t, i) => {
            const p = at(side, t)
            // Leaves take turns leaning out of the outline and into it, tilted the way the vine grows.
            const deg = (p.out * 180) / Math.PI + 90 + (i % 2 ? 180 : 0) + side * 25
            const size = (1.1 + (i % 3) * 0.2) * scale
            return (
              <g key={i} transform={`translate(${p.x.toFixed(1)} ${p.y.toFixed(1)}) rotate(${deg.toFixed(0)}) scale(${size.toFixed(2)})`}>
                <path className="grow-leaf" d={LEAF} style={{ animationDelay: `${(t * DRAW + 0.1).toFixed(2)}s` }} />
              </g>
            )
          })}
        </g>
      ))}
      {box && (
        <g transform={`translate(${cx} ${cy - ry - 2}) scale(${(1.4 * scale).toFixed(2)})`}>
          <path className="grow-leaf crown" d={LEAF} style={{ animationDelay: `${DRAW}s` }} />
        </g>
      )}
    </svg>
  )
}
