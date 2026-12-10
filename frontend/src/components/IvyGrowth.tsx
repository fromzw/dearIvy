import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { growIvy, LEAF } from './ivyShape'

/**
 * Ivy growing over the timer when a focus interval ends: two stems climb from the bottom of the clock round both
 * sides, putting out leaves as they go, small and bright at the tip and larger and darker behind it.
 * It plays once, then fades away. The stems follow a circle round the ring clocks and an oval round the others.
 */
export function IvyGrowth({ round }: { round: boolean }) {
  const ref = useRef<SVGSVGElement>(null)
  const [box, setBox] = useState<{ w: number; h: number } | null>(null)
  useLayoutEffect(() => {
    const p = ref.current?.parentElement
    if (p) setBox({ w: p.offsetWidth, h: p.offsetHeight })
  }, [])
  const plant = useMemo(() => (box ? growIvy({ ...box, round }) : null), [box, round])
  const w = box?.w ?? 320, h = box?.h ?? 320
  const s = (at: number) => ({ animationDelay: `${at.toFixed(2)}s` })

  return (
    <svg ref={ref} className="ivy-growth" width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      {plant && (
        <>
          <defs>
            <linearGradient id="ivy-sheen" x1="0" y1="1" x2="0.4" y2="0">
              <stop offset="0" stopColor="#fff" stopOpacity="0" />
              <stop offset="0.7" stopColor="#fff" stopOpacity="0.16" />
              <stop offset="1" stopColor="#fff" stopOpacity="0.28" />
            </linearGradient>
          </defs>
          <g className="ivy-roots">{plant.roots.map((r, i) => <path key={i} d={r.d} style={s(r.at)} />)}</g>
          <g className="ivy-stems">
            {plant.segs.map((g, i) => <path key={i} d={g.d} pathLength={1} strokeWidth={g.width}
              style={{ ...s(g.at), animationDuration: `${g.dur.toFixed(2)}s` }} />)}
          </g>
          <g className="ivy-leaves">
            {plant.leaves.map((l, i) => (
              <g key={i}>
                <line className="ivy-stalk" x1={l.px} y1={l.py} x2={l.x} y2={l.y} style={s(l.at - 0.08)} />
                <g transform={`translate(${l.x.toFixed(1)} ${l.y.toFixed(1)}) rotate(${l.deg.toFixed(0)}) scale(${l.size.toFixed(2)})`}>
                  <g className="ivy-leaf" style={s(l.at)}>
                    <path d={LEAF.d} fill={l.color} />
                    <path className="ivy-sheen" d={LEAF.d} fill="url(#ivy-sheen)" />
                    <path className="ivy-vein" d={LEAF.veins} />
                  </g>
                </g>
              </g>
            ))}
          </g>
        </>
      )}
    </svg>
  )
}
