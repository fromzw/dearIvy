/** Zone 6: a small progress ring with a label. Its meaning follows the mode (Figures 4.1 to 4.5). */
export function CornerStat({ value, title, sub, hint }: { value: number; title: string; sub: string; hint?: string }) {
  const c = 2 * Math.PI * 18
  return (
    <div className="zone z-br glass mastery" title={hint}>
      <div className="mini-ring">
        <svg width="48" height="48" viewBox="0 0 48 48" aria-hidden="true">
          <circle cx="24" cy="24" r="18" className="ring-track" />
          <circle cx="24" cy="24" r="18" className="ring-fill" strokeDasharray={c} strokeDashoffset={c * (1 - value)} transform="rotate(-90 24 24)" />
        </svg>
        <span>{Math.round(value * 100)}%</span>
      </div>
      <div>
        <strong>{title}</strong>
        <small>{sub}</small>
      </div>
    </div>
  )
}
