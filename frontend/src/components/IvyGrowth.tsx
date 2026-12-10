import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { growIvy, LEAF, type IvyLeaf, type IvySeg, type IvyStyle } from './ivyShape'

const delay = (at: number) => ({ animationDelay: `${at.toFixed(2)}s` })

function Stems({ segs }: { segs: IvySeg[] }) {
  return (
    <g className="ivy-stems">
      {segs.map((g, i) => <path key={i} d={g.d} pathLength={1} strokeWidth={g.width}
        style={{ ...delay(g.at), animationDuration: `${g.dur.toFixed(2)}s` }} />)}
    </g>
  )
}

function Leaves({ leaves }: { leaves: IvyLeaf[] }) {
  return (
    <g className="ivy-leaves">
      {leaves.map((l, i) => (
        <g key={i}>
          <line className="ivy-stalk" x1={l.px} y1={l.py} x2={l.x} y2={l.y} style={delay(l.at - 0.08)} />
          <g transform={`translate(${l.x.toFixed(1)} ${l.y.toFixed(1)}) rotate(${l.deg.toFixed(0)}) scale(${l.size.toFixed(2)})`}>
            <g className="ivy-leaf" style={delay(l.at)}>
              <path d={LEAF.d} fill={l.color} />
              <path className="ivy-sheen" d={LEAF.d} fill="url(#ivy-sheen)" />
              <path className="ivy-vein" d={LEAF.veins} />
            </g>
          </g>
        </g>
      ))}
    </g>
  )
}

/**
 * Ivy growing over the timer when a focus interval ends, in one of a few styles (see growIvy): stems grow out,
 * putting out leaves as they go, small and bright at the tip and larger and darker behind it. It plays once,
 * then fades away. It follows a circle round the ring clocks and the edges of the box-shaped ones.
 */
export function IvyGrowth({ round, style = 'climb', fade = true }: { round: boolean; style?: IvyStyle; fade?: boolean }) {
  const ref = useRef<SVGSVGElement>(null)
  const [box, setBox] = useState<{ w: number; h: number } | null>(null)
  useLayoutEffect(() => {
    const p = ref.current?.parentElement
    if (p) setBox({ w: p.offsetWidth, h: p.offsetHeight })
  }, [])
  const plant = useMemo(() => (box ? growIvy({ ...box, round, style }) : null), [box, round, style])
  const w = box?.w ?? 320, h = box?.h ?? 320

  return (
    <svg ref={ref} className={`ivy-growth ${fade ? '' : 'stay'}`} width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      {plant && (
        <>
          <defs>
            <linearGradient id="ivy-sheen" x1="0" y1="1" x2="0.4" y2="0">
              <stop offset="0" stopColor="#fff" stopOpacity="0" />
              <stop offset="0.7" stopColor="#fff" stopOpacity="0.16" />
              <stop offset="1" stopColor="#fff" stopOpacity="0.28" />
            </linearGradient>
          </defs>
          <g className="ivy-roots">{plant.roots.map((r, i) => <path key={i} d={r.d} style={delay(r.at)} />)}</g>
          <Stems segs={plant.segs.filter((g) => g.strand === undefined)} />
          {plant.strands.map((s, k) => (
            // hanging strands sway from where they hang once they've grown
            <g key={k} className="ivy-strand" style={{ transformOrigin: `${s.x.toFixed(1)}px ${s.y.toFixed(1)}px`, animationDelay: `${s.at.toFixed(2)}s` }}>
              <Stems segs={plant.segs.filter((g) => g.strand === k)} />
              <Leaves leaves={plant.leaves.filter((l) => l.strand === k)} />
            </g>
          ))}
          <Leaves leaves={plant.leaves.filter((l) => l.strand === undefined)} />
        </>
      )}
    </svg>
  )
}
