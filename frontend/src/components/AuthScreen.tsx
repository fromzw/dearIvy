import type { User } from '../data/authApi'
import { AuthForms } from './AuthForms'
import { IvyMark } from './IvyMark'

/** The welcome screen after the splash, shown until the student logs in, signs up or chooses to look around first. */
export function AuthScreen({ onDone, onGuest }: { onDone: (u: User) => void; onGuest: () => void }) {
  return (
    <div className="overlay auth-screen" role="dialog" aria-modal="true" aria-labelledby="auth-t">
      <div className="glass auth-card">
        <header className="auth-head">
          <IvyMark mood="welcome" size={40} />
          <h3 id="auth-t" className="display">Welcome to DearIvy</h3>
          <p className="muted">Log in to pick up where you left off, or make an account in a minute.</p>
        </header>
        <AuthForms onDone={onDone} />
        <button className="link-btn muted auth-guest" onClick={onGuest}>Look around without an account</button>
      </div>
    </div>
  )
}
