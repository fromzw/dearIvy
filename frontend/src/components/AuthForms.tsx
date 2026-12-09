import { useRef, useState, type FormEvent } from 'react'
import { accountToMove, ageFrom, birthdayProblem, emailOk, logIn, MIN_PASSWORD, passwordProblem, signUp, usernameProblem, type SocialPending, type User } from '../data/authApi'
import { squareImage } from '../lib/image'
import { Image as ImageIcon, User as UserIcon } from './Icons'
import { FinishSignUp, SocialButtons } from './SocialSignIn'

/** A round profile photo, or the student's initials on the accent colour. */
export function Avatar({ name, photo, size = 44 }: { name: string; photo: string | null; size?: number }) {
  const initials = name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('')
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.38 }} aria-hidden="true">
      {photo ? <img src={photo} alt="" /> : initials || <UserIcon size={size * 0.5} />}
    </span>
  )
}

/** The round photo picker used on sign-up and in the account editor. */
export function PhotoPicker({ name, photo, set, size = 84 }: { name: string; photo: string | null; set: (p: string | null) => void; size?: number }) {
  const file = useRef<HTMLInputElement>(null)
  const [err, setErr] = useState<string | null>(null)
  const choose = async (f: File | undefined) => {
    setErr(null)
    if (!f) return
    if (!f.type.startsWith('image/')) return setErr('Please choose a picture (JPEG, PNG or WebP).')
    try { set(await squareImage(f)) } catch (e) { setErr((e as Error).message) }
  }
  return (
    <div className="photo-picker">
      <button type="button" className="photo-btn" onClick={() => file.current?.click()} aria-label={photo ? 'Change profile photo' : 'Add a profile photo'}>
        <Avatar name={name} photo={photo} size={size} />
        <span className="photo-badge"><ImageIcon size={14} /></span>
      </button>
      <div className="photo-text">
        <button type="button" className="link-btn" onClick={() => file.current?.click()}>{photo ? 'Change photo' : 'Add a photo'}</button>
        {photo && <button type="button" className="link-btn muted" onClick={() => set(null)}>Remove</button>}
        {err && <small className="form-error">{err}</small>}
      </div>
      <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { void choose(e.target.files?.[0]); e.target.value = '' }} />
    </div>
  )
}

const today = () => new Date().toISOString().slice(0, 10)

/** Log in and sign up, as tabs. Used on the welcome screen and on the Account page when signed out. */
export function AuthForms({ onDone, start = 'login' }: { onDone: (u: User) => void; start?: 'login' | 'signup' }) {
  const [tab, setTab] = useState(start)
  const [name, setName] = useState('')
  // A student signed in before accounts moved online logs in once more to move theirs; their details are filled in.
  const [toMove] = useState(accountToMove)
  const [email, setEmail] = useState(() => toMove?.username || toMove?.email || '')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [birthday, setBirthday] = useState('')
  const [photo, setPhoto] = useState<string | null>(null)
  const [consent, setConsent] = useState(false)
  const [remember, setRemember] = useState(true)
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [forgot, setForgot] = useState(false)
  // A first Google, Apple or Facebook sign-in, waiting for a username and birthday.
  const [pending, setPending] = useState<SocialPending | null>(null)
  const minor = /^\d{4}-\d{2}-\d{2}$/.test(birthday) && ageFrom(birthday) < 18 && ageFrom(birthday) >= 13

  const go = (t: typeof tab) => { setTab(t); setErr(null); setForgot(false) }
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setErr(null)
    if (tab === 'signup') {
      const bad = !name.trim() ? 'Please enter your name.'
        : usernameProblem(username) ?? (!emailOk(email) ? 'Please enter a valid email address.' : null)
          ?? birthdayProblem(birthday) ?? passwordProblem(password) ?? (password !== confirm ? 'The two passwords don’t match.' : null)
      if (bad) return setErr(bad)
    } else if (!email || !password) return setErr('Please enter your username or email, and your password.')
    setBusy(true)
    try {
      onDone(tab === 'signup'
        ? await signUp({ name, username, email, password, birthday, photo, guardianConsent: consent && minor })
        : await logIn(email, password, remember))
    } catch (x) { setErr((x as Error).message) } finally { setBusy(false) }
  }

  if (pending) {
    return (
      <div className="auth">
        <FinishSignUp pending={pending} onDone={onDone} onCancel={() => setPending(null)} />
      </div>
    )
  }

  return (
    <div className="auth">
      <SocialButtons remember={remember} onDone={onDone} onPending={setPending} />
      <div className="segmented auth-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'login'} className={tab === 'login' ? 'on' : ''} onClick={() => go('login')}>Log in</button>
        <button type="button" role="tab" aria-selected={tab === 'signup'} className={tab === 'signup' ? 'on' : ''} onClick={() => go('signup')}>Sign up</button>
      </div>
      <form className="auth-form" onSubmit={submit} noValidate>
        {toMove && tab === 'login' && <p className="muted small auth-note">DearIvy now keeps accounts online, so you can log in on any device. Enter your password once to move your account over. Your notes and settings stay as they are.</p>}
        {tab === 'signup' && (
          <>
            <PhotoPicker name={name} photo={photo} set={setPhoto} />
            <label className="field"><span>Full name</span>
              <input autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" autoFocus />
            </label>
            <label className="field"><span>Username</span>
              <span className="at-input"><b aria-hidden="true">@</b>
                <input autoComplete="username" value={username} maxLength={20} placeholder="e.g. ivy.learner"
                  onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9._]/g, ''))} />
              </span>
            </label>
          </>
        )}
        <label className="field"><span>{tab === 'signup' ? 'Email' : 'Username or email'}</span>
          <input type={tab === 'signup' ? 'email' : 'text'} autoCapitalize="none" autoComplete={tab === 'signup' ? 'email' : 'username'} value={email} onChange={(e) => setEmail(e.target.value)}
            placeholder={tab === 'signup' ? 'you@example.com' : 'username or you@example.com'} autoFocus={tab === 'login'} />
        </label>
        {tab === 'signup' && (
          <label className="field"><span>Birthday</span>
            <input type="date" autoComplete="bday" value={birthday} max={today()} min="1900-01-01" onChange={(e) => setBirthday(e.target.value)} />
          </label>
        )}
        <label className="field"><span>Password</span>
          <span className="pw">
            <input type={show ? 'text' : 'password'} autoComplete={tab === 'signup' ? 'new-password' : 'current-password'} value={password} onChange={(e) => setPassword(e.target.value)}
              placeholder={tab === 'signup' ? `At least ${MIN_PASSWORD} characters, with a number` : ''} />
            <button type="button" className="link-btn" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'}>{show ? 'Hide' : 'Show'}</button>
          </span>
        </label>
        {tab === 'signup' && (
          <label className="field"><span>Confirm password</span>
            <input type={show ? 'text' : 'password'} autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          </label>
        )}
        {tab === 'signup' && minor && (
          <label className="check"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            <span>My parent or guardian agrees to DearIvy storing my study records.</span></label>
        )}
        {tab === 'login' && (
          <div className="auth-row">
            <label className="check"><input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /><span>Keep me logged in</span></label>
            <button type="button" className="link-btn" onClick={() => setForgot(!forgot)}>Forgot password?</button>
          </div>
        )}
        {forgot && tab === 'login' && <p className="muted small auth-note">Resetting a password by email isn’t available yet. If you’re still logged in on another device, you can change it there under Account. Otherwise, sign up again with a different email.</p>}
        {err && <p className="form-error" role="alert">{err}</p>}
        <button className="btn btn-accent auth-submit" disabled={busy}>{busy ? 'One moment…' : tab === 'signup' ? 'Create account' : 'Log in'}</button>
        <p className="muted small auth-switch">
          {tab === 'login' ? <>New to DearIvy? <button type="button" className="link-btn" onClick={() => go('signup')}>Create an account</button></>
            : <>Already have an account? <button type="button" className="link-btn" onClick={() => go('login')}>Log in</button></>}
        </p>
      </form>
    </div>
  )
}
