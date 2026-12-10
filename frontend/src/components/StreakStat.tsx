import { IvyMark } from './IvyMark'

interface Props {
  streak: number // full focus cycles finished
  done: number // focus intervals finished in the current cycle
  cycle: number // focus intervals per cycle
  bump: number // goes up each time a cycle is finished here, so the ivy jiggles and the number counts up
}

/** Zone 6 in Focus mode: the study streak, as Ivy's sprig with the number of full focus cycles beside it. */
export function StreakStat({ streak, done, cycle, bump }: Props) {
  const left = cycle - done
  return (
    <div className="zone z-br glass mastery streak-stat" title="A full focus cycle is every focus interval up to the long break"
      aria-label={`Study streak: ${streak} full focus cycle${streak === 1 ? '' : 's'}`}>
      <span key={bump} className={`streak-ivy ${bump ? 'jiggle' : ''}`}>
        <IvyMark mood="welcome" size={34} />
        <strong key={streak} className={`streak-num display ${bump ? 'pop' : ''}`}>{streak}</strong>
      </span>
      <div>
        <strong>Study streak</strong>
        <small>{left <= 0 ? 'Cycle done · enjoy the long break' : `${left} focus interval${left === 1 ? '' : 's'} to the next`}</small>
      </div>
    </div>
  )
}
