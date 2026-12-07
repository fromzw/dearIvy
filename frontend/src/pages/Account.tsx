import { useState } from 'react'
import { IvyMark } from '../components/IvyMark'
import { student } from '../data/sample'

/** Account: profile, age group and the destructive progress reset, guarded by Ivy's Alert state. */
export function Account({ onAlert, onReset }: { onAlert: (on: boolean) => void; onReset: () => void }) {
  const [confirm, setConfirm] = useState(false)
  const [typed, setTyped] = useState('')
  const [done, setDone] = useState(false)
  const ask = (on: boolean) => { setConfirm(on); setTyped(''); onAlert(on) }

  return (
    <div className="account">
      <dl className="facts">
        <div><dt>Name</dt><dd>{student.name}</dd></div>
        <div><dt>Email</dt><dd>{student.email}</dd></div>
        <div><dt>Age group</dt><dd>{student.ageGroup}</dd></div>
        <div><dt>Member since</dt><dd>{student.joined}</dd></div>
      </dl>
      <p className="muted small">Learners under 18 need a parent or guardian’s consent before their study records are stored.</p>
      <div className="panel-actions">
        <button className="btn btn-ghost">Download my data</button>
        <button className="btn btn-ghost">Sign out</button>
      </div>
      <div className="danger">
        <div>
          <strong>Reset learning progress</strong>
          <small>Sets every topic’s mastery and every card’s schedule back to the start. Your notes and cards stay.</small>
        </div>
        {!confirm && <button className="btn btn-ghost" onClick={() => ask(true)}>{done ? 'Progress was reset' : 'Reset…'}</button>}
      </div>
      {confirm && (
        <form className="confirm" onSubmit={(e) => { e.preventDefault(); onReset(); setDone(true); ask(false) }}>
          <p><IvyMark mood="alert" size={18} /> Careful, this can’t be undone. Type <strong>RESET</strong> to confirm.</p>
          <input value={typed} onChange={(e) => setTyped(e.target.value)} aria-label="Type RESET to confirm" autoFocus />
          <button className="btn btn-danger" disabled={typed !== 'RESET'}>Reset progress</button>
          <button type="button" className="btn btn-ghost" onClick={() => ask(false)}>Cancel</button>
        </form>
      )}
    </div>
  )
}
