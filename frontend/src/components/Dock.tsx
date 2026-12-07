import type { Mode } from '../prefs'
import { Cards, Clock, Monitor, Moon } from './Icons'

const items: { mode: Mode; label: string; Icon: typeof Clock }[] = [
  { mode: 'focus', label: 'Focus', Icon: Clock },
  { mode: 'lecture', label: 'Lecture', Icon: Monitor },
  { mode: 'review', label: 'Review', Icon: Cards },
  { mode: 'ambient', label: 'Ambient', Icon: Moon },
]

/** Zone 5: the mode dock. It never moves, so the student learns it once. */
export function Dock({ mode, onChange }: { mode: Mode; onChange: (m: Mode) => void }) {
  return (
    <nav className="zone z-bc glass dock" aria-label="Study modes">
      <span className="dock-pill" aria-hidden="true" style={{ opacity: items.some((i) => i.mode === mode) ? 1 : 0, transform: `translateX(${Math.max(0, items.findIndex((i) => i.mode === mode)) * 74}px)` }} />
      {items.map(({ mode: m, label, Icon }) => (
        <button key={m} className={`dock-item ${m === mode ? 'on' : ''}`} aria-current={m === mode ? 'page' : undefined} onClick={() => onChange(m)}>
          <Icon size={18} />
          <span>{label}</span>
        </button>
      ))}
    </nav>
  )
}
