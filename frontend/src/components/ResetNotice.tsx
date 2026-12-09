import { IvyMark } from './IvyMark'

function spoken(sec: number) {
  const m = Math.floor(sec / 60), s = Math.round(sec % 60)
  return m ? `${m} min ${s} s` : `${s} s`
}

/** Focus reset notice (Figure 4.9c), in Ivy's Playful Accountability state. */
export function ResetNotice({ lostSeconds, onRestart, onEnd, kept = 'Completed Pomodoros, reading progress and card ratings are kept.', className = '', where = 'DearIvy', reason, blocked, onUnpair }: {
  lostSeconds: number; onRestart: () => void; onEnd: () => void; kept?: string; className?: string; where?: string
  /** Says what happened instead of "you left …", e.g. DearIvy was opened on another device. */
  reason?: string
  /** Why Restart can't be pressed yet, e.g. the paired phone is still away from its timer. */
  blocked?: string; onUnpair?: () => void
}) {
  return (
    <div className={`overlay ${className}`} role="alertdialog" aria-modal="true" aria-labelledby="reset-t">
      <div className="glass reset">
        <IvyMark mood="playful" size={40} />
        <h3 id="reset-t" className="display">Focus interval reset</h3>
        <p>{reason ?? `You left ${where} for another tab or app`}, so {spoken(lostSeconds)} of focus was not counted.</p>
        {kept && <p className="muted">{kept}</p>}
        <p className="muted small reset-ivy">Ivy: Let’s try again. Put the phone away and I’ll keep watch!</p>
        {blocked && <p className="reset-blocked" role="status">{blocked}</p>}
        <div className="controls">
          <button className="btn btn-accent" onClick={onRestart} disabled={!!blocked} autoFocus={!blocked}>Restart focus</button>
          <button className="btn btn-ghost" onClick={onEnd}>End session</button>
          {blocked && onUnpair && <button className="btn btn-ghost" onClick={onUnpair}>Unpair phone</button>}
        </div>
      </div>
    </div>
  )
}
