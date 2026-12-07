import { IvyMark } from './IvyMark'
import { fmt } from './TimerRing'

/** Focus reset notice (Figure 4.9c), in Ivy's Playful Accountability state. */
export function ResetNotice({ lostSeconds, onRestart }: { lostSeconds: number; onRestart: () => void }) {
  return (
    <div className="overlay" role="alertdialog" aria-modal="true" aria-labelledby="reset-t">
      <div className="glass reset">
        <IvyMark mood="playful" size={40} />
        <h3 id="reset-t" className="display">Caught you wandering!</h3>
        <p>You left the study page, so this focus interval was reset. {fmt(lostSeconds)} of focus time was not counted.</p>
        <p className="muted">Your completed Pomodoros, reading progress and card ratings are safe.</p>
        <button className="btn btn-accent" onClick={onRestart} autoFocus>Restart focus</button>
      </div>
    </div>
  )
}
