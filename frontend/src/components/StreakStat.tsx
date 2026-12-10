import { IvyMark } from './IvyMark'

interface Props {
  streak: number // days in a row with some study, as on the dashboard
  done: number // focus intervals finished in the current cycle
  cycle: number // focus intervals per cycle
  bump: number // goes up each time a full focus cycle is finished here, so the ivy jiggles
}

/** Zone 6 in Focus mode: the study streak, as Ivy's sprig with the days in a row beside it. */
export function StreakStat({ streak, done, cycle, bump }: Props) {
  const left = cycle - done
  return (
    <div className="zone z-br glass mastery streak-stat" title="Days in a row with some study. A full focus cycle is every focus interval up to the long break."
      aria-label={`Study streak: ${streak} day${streak === 1 ? '' : 's'} in a row`}>
      <span key={bump} className={`streak-ivy ${bump ? 'jiggle' : ''}`}>
        <IvyMark mood="welcome" size={34} />
        <strong key={streak} className={`streak-num display ${bump ? 'pop' : ''}`}>{streak}</strong>
      </span>
      <div>
        <strong>{streak === 1 ? 'Day' : 'Days'} in a row</strong>
        <small>{left <= 0 ? 'Cycle done · enjoy the long break' : `${left} focus interval${left === 1 ? '' : 's'} to a full cycle`}</small>
      </div>
    </div>
  )
}
