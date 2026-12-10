import { LEAF } from './ivyShape'

interface Props {
  streak: number // days in a row with at least one full focus cycle
  done: number // focus intervals finished in the current cycle
  cycle: number // focus intervals per cycle
  bump: number // goes up each time a full focus cycle is finished here, so the wreath jiggles
}

const R = 21
/** Where the wreath is after a share f of the cycle: it starts at the bottom and grows round the left side. */
const at = (f: number) => { const a = Math.PI / 2 + f * 2 * Math.PI; return { x: Math.cos(a) * R, y: Math.sin(a) * R, deg: (a * 180) / Math.PI } }

/**
 * Zone 6 in Focus mode: the study streak. The number of days sits inside a small ivy wreath that grows a leaf for
 * each focus interval in the current cycle, and closes when the cycle is done.
 */
export function StreakStat({ streak, done, cycle, bump }: Props) {
  const left = cycle - done
  const f = Math.min(1, done / cycle)
  const end = at(f)
  const arc = f >= 1 ? `M0 ${R}A${R} ${R} 0 1 1 0 ${-R}A${R} ${R} 0 1 1 0 ${R}`
    : f > 0 ? `M0 ${R}A${R} ${R} 0 ${f > 0.5 ? 1 : 0} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}` : ''
  return (
    <div className="zone z-br glass mastery streak-stat" title="Days in a row with at least one full focus cycle: every focus interval up to the long break."
      aria-label={`Study streak: ${streak} day${streak === 1 ? '' : 's'} in a row. ${done} of ${cycle} focus intervals done this cycle.`}>
      <svg key={bump} className={`streak-wreath ${bump ? 'jiggle' : ''}`} width="58" height="58" viewBox="-29 -29 58 58" aria-hidden="true">
        <circle r={R} className="wreath-track" />
        {arc && <path d={arc} className="wreath-vine" />}
        {Array.from({ length: done }, (_, i) => [0, 1].map((k) => {
          // two leaves per finished interval: a big one leaning out, a small new one leaning in
          const p = at((i + (k ? 0.8 : 0.4)) / cycle)
          return (
            <g key={`${i}-${k}`} transform={`translate(${p.x.toFixed(2)} ${p.y.toFixed(2)}) rotate(${(p.deg + 180 + (k ? -60 : 60)).toFixed(0)}) scale(${k ? 0.42 : 0.62})`}>
              <g className={`wreath-leaf ${k ? 'young' : ''}`} style={{ animationDelay: `${(i * 2 + k) * 0.06}s` }}>
                <path d={LEAF.d} />
                <path className="ivy-vein" d={LEAF.veins} />
              </g>
            </g>
          )
        }))}
        <text key={streak} y="7" textAnchor="middle" className={`streak-num display ${bump ? 'pop' : ''}`}>{streak}</text>
      </svg>
      <div>
        <strong>{streak === 1 ? 'Day' : 'Days'} in a row</strong>
        <small>{left <= 0 ? 'Cycle done · enjoy the long break' : `${done} of ${cycle} focus intervals this cycle`}</small>
      </div>
    </div>
  )
}
