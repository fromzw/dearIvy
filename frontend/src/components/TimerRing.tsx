import type { Phase } from '../hooks/usePomodoro'

const label: Record<Phase, string> = { focus: 'Focus', short: 'Short break', long: 'Long break' }

export function fmt(sec: number) {
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

export function TimerRing({ remaining, progress, phase, caption, size = 300 }: { remaining: number; progress: number; phase: Phase; caption?: string; size?: number }) {
  const r = size / 2 - 10
  const c = 2 * Math.PI * r
  return (
    <div className="timer-ring" style={{ width: size, height: size }} role="timer" aria-label={`${label[phase]}, ${fmt(remaining)} left`}>
      <svg width={size} height={size}>
        <circle cx={size / 2} cy={size / 2} r={r} className="ring-track" />
        <circle cx={size / 2} cy={size / 2} r={r} className="ring-fill"
          strokeDasharray={c} strokeDashoffset={c * (1 - progress)}
          transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      </svg>
      <div className="ring-center">
        <span className="ring-phase">{label[phase]}</span>
        <span className="ring-time display">{fmt(remaining)}</span>
        {caption && <span className="ring-caption">{caption}</span>}
      </div>
    </div>
  )
}
