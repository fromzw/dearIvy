import type { Phase } from '../hooks/usePomodoro'
import type { ClockStyle } from '../prefs'

const label: Record<Phase, string> = { focus: 'Focus', short: 'Short break', long: 'Long break' }

export function fmt(sec: number) {
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

interface Props {
  remaining: number
  progress: number
  phase: Phase
  running?: boolean
  done?: number // focus intervals finished in this cycle
  cycle?: number // focus intervals per cycle
  size?: number
  clock?: ClockStyle
}


/** One flip-card digit: the key changes with the digit, so each change replays the flip. */
function FlipDigit({ d }: { d: string }) {
  return (
    <span className="flip-card">
      <span key={d} className="flip-face">{d}</span>
    </span>
  )
}

/** The Pomodoro ring: a frosted disc, a fine minute dial, a glowing arc and one dot per interval in the cycle. */
export function TimerRing({ remaining, progress, phase, running, done = 0, cycle = 4, size = 320, clock = 'Ring' }: Props) {
  const aria = { role: 'timer', 'aria-label': `${label[phase]}, ${fmt(remaining)} left` }
  const cls = `timer-ring clock-${clock.toLowerCase()} phase-${phase} ${running ? 'running' : ''}`
  const dots = (
    <span className="ring-dots" aria-label={`${done} of ${cycle} focus intervals done`}>
      {Array.from({ length: cycle }, (_, i) => <i key={i} className={i < done ? 'on' : i === done && phase === 'focus' ? 'now' : ''} />)}
    </span>
  )
  const time = fmt(remaining)

  if (clock === 'Digital' || clock === 'Minimal') {
    return (
      <div className={cls} {...aria}>
        <span className="ring-phase">{label[phase]}</span>
        <span className="ring-time display">{time}</span>
        {clock === 'Digital' && <span className="digi-bar"><span style={{ width: `${progress * 100}%` }} /></span>}
        {dots}
      </div>
    )
  }
  if (clock === 'Flip') {
    return (
      <div className={cls} {...aria}>
        <span className="ring-phase">{label[phase]}</span>
        <span className="flip display" aria-hidden="true">
          <FlipDigit d={time[0]} /><FlipDigit d={time[1]} /><span className="flip-colon">:</span><FlipDigit d={time[3]} /><FlipDigit d={time[4]} />
        </span>
        {dots}
      </div>
    )
  }
  if (clock === 'Analog' || clock === 'Dots') {
    const deg = progress * 360
    const n = 60
    return (
      <div className={cls} style={{ width: size, height: size, ['--deg' as string]: `${deg}deg` }} {...aria}>
        <div className="ring-disc" />
        {clock === 'Analog' ? (
          <>
            <div className="analog-pie" />
            {Array.from({ length: 12 }, (_, i) => <i key={i} className="analog-mark" style={{ transform: `rotate(${i * 30}deg)` }} />)}
            <div className="analog-hand" />
            <div className="analog-pin" />
          </>
        ) : (
          Array.from({ length: n }, (_, i) => (
            <i key={i} className={`orbit-dot ${i < Math.round(progress * n) ? 'on' : ''} ${i === Math.round(progress * n) && running ? 'head' : ''}`}
              style={{ transform: `rotate(${(i / n) * 360}deg) translateY(-${size / 2 - 16}px)` }} />
          ))
        )}
        <div className={`ring-center ${clock === 'Analog' ? 'analog-center' : ''}`}>
          <span className="ring-phase">{label[phase]}</span>
          <span className="ring-time display">{time}</span>
          {dots}
        </div>
      </div>
    )
  }

  const c = size / 2
  const r = c - 14
  const len = 2 * Math.PI * r
  const a = progress * 2 * Math.PI - Math.PI / 2
  const ticks = Array.from({ length: 60 }, (_, i) => {
    const t = (i / 60) * 2 * Math.PI
    const inner = r - (i % 5 === 0 ? 14 : 9)
    const outer = r - 5
    return <line key={i} x1={c + Math.cos(t) * inner} y1={c + Math.sin(t) * inner} x2={c + Math.cos(t) * outer} y2={c + Math.sin(t) * outer}
      className={i % 5 === 0 ? 'tick major' : 'tick'} />
  })
  return (
    <div className={cls} style={{ width: size, height: size }} {...aria}>
      <div className="ring-disc" />
      <svg width={size} height={size}>
        <defs>
          <linearGradient id="ring-grad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" className="rg-a" />
            <stop offset="100%" className="rg-b" />
          </linearGradient>
        </defs>
        <g>{ticks}</g>
        <circle cx={c} cy={c} r={r} className="ring-track" />
        <circle cx={c} cy={c} r={r} className="ring-fill" stroke="url(#ring-grad)" strokeDasharray={len} strokeDashoffset={len * (1 - progress)} transform={`rotate(-90 ${c} ${c})`} />
        {progress > 0.002 && <circle cx={c + Math.cos(a) * r} cy={c + Math.sin(a) * r} r="6" className="ring-cap" />}
      </svg>
      <div className="ring-center">
        <span className="ring-phase">{label[phase]}</span>
        <span className="ring-time display">{time}</span>
        {dots}
      </div>
    </div>
  )
}
