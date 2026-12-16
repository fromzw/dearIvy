import type { CSSProperties } from 'react'
import type { Diagram } from '../lib/slideText'

// One colour per step or branch, so a part of the diagram is easy to find again on the slide.
const HUES = ['#2f6b4a', '#3a6ea5', '#b0683a', '#7a52a3', '#a8435f', '#2f8a86']
const hue = (i: number) => HUES[i % HUES.length]

/** Draws a slide's diagram: a flow, a cycle, a mind map, a comparison or a bar chart. */
export function SlideDiagram({ d }: { d: Diagram }) {
  if (d.type === 'flow') {
    return (
      <ol className="dg-flow" aria-label={`${d.title}, in ${d.steps.length} steps`}>
        {d.steps.map((s, i) => (
          <li key={i} style={{ '--hue': hue(i) } as CSSProperties}>
            <span className="dg-num">{i + 1}</span>
            <div><b>{s.label}</b>{s.detail && <span>{s.detail}</span>}</div>
          </li>
        ))}
      </ol>
    )
  }
  if (d.type === 'cycle') {
    const n = d.steps.length
    const R = 38 // percent of the box, from its centre
    return (
      <div className="dg-cycle" role="img" aria-label={`${d.title}: ${d.steps.map((s) => s.label).join(', then ')}, then back to the start`}>
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <defs>
            <marker id="dg-arrow" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
              <path d="M0 0 10 5 0 10z" fill="currentColor" />
            </marker>
          </defs>
          {d.steps.map((_, i) => {
            // An arc from just after one step to just before the next, round the circle clockwise.
            const a0 = ((i + 0.22) / n) * 2 * Math.PI - Math.PI / 2, a1 = ((i + 0.78) / n) * 2 * Math.PI - Math.PI / 2
            const p = (a: number) => `${50 + R * Math.cos(a)} ${50 + R * Math.sin(a)}`
            return <path key={i} d={`M${p(a0)} A${R} ${R} 0 0 1 ${p(a1)}`} fill="none" stroke="currentColor" strokeWidth="0.8" markerEnd="url(#dg-arrow)" />
          })}
        </svg>
        <span className="dg-cycle-mid">{d.title}</span>
        {d.steps.map((s, i) => {
          const a = (i / n) * 2 * Math.PI - Math.PI / 2
          return (
            <div key={i} className="dg-cycle-node" style={{ left: `${50 + R * Math.cos(a)}%`, top: `${50 + R * Math.sin(a)}%`, '--hue': hue(i) } as CSSProperties} title={s.detail}>
              <span className="dg-num">{i + 1}</span>{s.label}
            </div>
          )
        })}
      </div>
    )
  }
  if (d.type === 'mindmap') {
    return (
      <div className="dg-mind">
        <div className="dg-root">{d.title}</div>
        <ul>
          {d.branches.map((b, i) => (
            <li key={i} style={{ '--hue': hue(i) } as CSSProperties}>
              <b>{b.label}</b>
              {b.detail && <span>{b.detail}</span>}
              {b.children && <div className="dg-chips">{b.children.map((c, k) => <i key={k}>{c}</i>)}</div>}
            </li>
          ))}
        </ul>
      </div>
    )
  }
  if (d.type === 'compare') {
    return (
      <div className="dg-compare">
        {d.rows.map((r, i) => (
          <section key={i} style={{ '--hue': hue(i) } as CSSProperties}>
            <h5>{r.label}</h5>
            <dl>{d.columns.map((c, k) => r.cells[k] ? <div key={k}><dt>{c}</dt><dd>{r.cells[k]}</dd></div> : null)}</dl>
          </section>
        ))}
      </div>
    )
  }
  if (d.type !== 'chart') return null
  // Values that differ a thousandfold (1 ns against 16,000 ns) are drawn on a log scale, or the small ones vanish.
  const vals = d.bars.map((b) => b.value).filter((v) => v > 0)
  const log = vals.length >= 2 && Math.max(...vals) / Math.min(...vals) > 50
  const size = (v: number) => (log ? Math.log10(v + 1) : v)
  const max = Math.max(...d.bars.map((b) => size(b.value)), 0) || 1
  return (
    <div className="dg-chart" role="img" aria-label={`${d.title}: ${d.bars.map((b) => `${b.label} ${b.value}${d.unit ?? ''}`).join(', ')}`}>
      {d.bars.map((b, i) => (
        <div key={i} className="dg-bar">
          <span className="dg-bar-label">{b.label}</span>
          <span className="dg-bar-track"><span style={{ width: `${Math.max(2, (size(b.value) / max) * 100)}%`, background: hue(i) }} /></span>
          <span className="dg-bar-value">{b.value.toLocaleString()}{d.unit ?? ''}</span>
        </div>
      ))}
      {log && <small className="dg-note">Log scale, so the small values still show</small>}
    </div>
  )
}
