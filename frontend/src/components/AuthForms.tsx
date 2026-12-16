import { useEffect, useRef, useState, type FormEvent } from 'react'
import { accountToMove, ageFrom, birthdayProblem, emailOk, logIn, MIN_PASSWORD, passwordProblem, resetPassword, sendResetCode, signUp, usernameProblem, verifyEmailWithGoogle, type Code, type CodeSent, type GoogleVerified, type SocialPending, type User } from '../data/authApi'
import { squareImage } from '../lib/image'
import { pictureToPhoto, socialCredential } from '../lib/socialSignIn'
import { Check, Image as ImageIcon, User as UserIcon } from './Icons'
import { FinishSignUp, ProviderLogo, SocialButtons, useProviders } from './SocialSignIn'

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

/** The step after sign-up where the student types the 6-digit code emailed to them. */
export function CodeStep({ sent, code, setCode, onResend, onBack, busy, purpose = 'to finish making your account' }: {
  sent: CodeSent; code: string; setCode: (c: string) => void; onResend: () => void; onBack: () => void; busy: boolean; purpose?: string
}) {
  // Counts down to when another code can be sent.
  const [left, setLeft] = useState(sent.wait)
  useEffect(() => {
    setLeft(sent.wait)
    const t = setInterval(() => setLeft((n) => (n > 0 ? n - 1 : 0)), 1000)
    return () => clearInterval(t)
  }, [sent])
  return (
    <>
      <p className="muted small auth-note">We emailed a 6-digit code to <b>{sent.email}</b>. Enter it {purpose}. It may take a minute to arrive, so check your spam folder too.</p>
      <label className="field"><span>Verification code</span>
        <input className="code-input" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="123456" autoFocus
          value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} />
      </label>
      <div className="auth-row">
        <button type="button" className="link-btn muted" onClick={onBack}>Change email</button>
        <button type="button" className="link-btn" disabled={busy || left > 0} onClick={onResend}>{left > 0 ? `Send a new code in ${left}s` : 'Send a new code'}</button>
      </div>
    </>
  )
}

/** Forgot password: an emailed code, then a new password. Every other session ends and the student is logged in. */
function ForgotPassword({ start, remember, onDone, onCancel }: { start: string; remember: boolean; onDone: (u: User) => void; onCancel: () => void }) {
  const [email, setEmail] = useState(start.includes('@') ? start : '')
  const [sent, setSent] = useState<CodeSent | null>(null)
  const [code, setCode] = useState('')
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const ask = async () => {
    setErr(null); setBusy(true)
    try { setSent(await sendResetCode(email)); setCode('') } catch (x) { setErr((x as Error).message) } finally { setBusy(false) }
  }
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!sent) return ask()
    const bad = code.length !== 6 ? 'Enter the 6-digit code from the email.' : passwordProblem(pw) ?? (pw !== pw2 ? 'The two passwords don’t match.' : null)
    if (bad) return setErr(bad)
    setErr(null); setBusy(true)
    try { onDone(await resetPassword(sent.email, code, pw, remember)) } catch (x) { setErr((x as Error).message) } finally { setBusy(false) }
  }
  return (
    <form className="auth-form" onSubmit={submit} noValidate>
      <p className="section-label">Reset your password</p>
      {!sent ? (
        <>
          <p className="muted small auth-note">Enter the email you signed up with and we’ll send you a code to set a new password.</p>
          <label className="field"><span>Email</span>
            <input type="email" autoCapitalize="none" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" autoFocus />
          </label>
        </>
      ) : (
        <>
          <CodeStep sent={sent} code={code} setCode={setCode} busy={busy} purpose="with a new password. If no account uses this email, no code is sent"
            onResend={() => void ask()} onBack={() => { setSent(null); setErr(null) }} />
          <label className="field"><span>New password</span>
            <input type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder={`At least ${MIN_PASSWORD} characters, with a number`} />
          </label>
          <label className="field"><span>Confirm new password</span>
            <input type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} />
          </label>
        </>
      )}
      {err && <p className="form-error" role="alert">{err}</p>}
      <button className="btn btn-accent auth-submit" disabled={busy}>{busy ? 'One moment…' : sent ? 'Set new password and log in' : 'Email me a code'}</button>
      <button type="button" className="link-btn muted" onClick={onCancel}>Back to log in</button>
    </form>
  )
}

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
  // A first Google sign-in, waiting for a username and birthday.
  const [pending, setPending] = useState<SocialPending | null>(null)
  // After sign-up: the code emailed to the student, waiting to be typed in.
  const [sent, setSent] = useState<CodeSent | null>(null)
  const [code, setCode] = useState('')
  // set once the email has been verified with google
  const ids = useProviders()
  const [google, setGoogle] = useState<GoogleVerified | null>(null)
  const canGoogle = tab === 'signup' && Boolean(ids?.google)
  const minor = /^\d{4}-\d{2}-\d{2}$/.test(birthday) && ageFrom(birthday) < 18 && ageFrom(birthday) >= 13

  const go = (t: typeof tab) => { setTab(t); setErr(null); setForgot(false); setSent(null); setCode('') }
  const send = async (c?: Code, g = google) => {
    setBusy(true)
    try {
      const r = tab === 'signup'
        ? await signUp({ name, username, email: g?.email ?? email, password, birthday, photo, guardianConsent: consent && minor }, c, g)
        : await logIn(email, password, remember, c)
      if ('codeSent' in r) { setSent(r); if (c?.resend) setCode('') } else onDone(r)
    } catch (x) {
      // google token expires after ~1h, make them verify again
      if ((x as { code?: string }).code === 'verify_needed') setErr(canGoogle ? (x as Error).message : tab === 'login'
        ? 'Moving this account online needs its email verified, and email codes aren’t switched on yet. Please try again later.'
        : 'New accounts need their email verified, and this site can’t email codes yet. Sign up on dearivy.site in a browser and verify with Google.')
      else if (g && (x as { code?: string }).code === 'social_failed') { setGoogle(null); setErr('Your Google check has expired. Press Verify with Google again.') }
      else setErr((x as Error).message)
    } finally { setBusy(false) }
  }
  // opens the google popup, has to be called from a click or the browser blocks it
  const verifyGoogle = async (fromCodeStep = false) => {
    if (!ids) return
    setErr(null); setBusy(true)
    let g: GoogleVerified
    try { g = await verifyEmailWithGoogle(await socialCredential('google', ids)) } catch (x) { setBusy(false); return setErr((x as Error).message) }
    setBusy(false)
    if (fromCodeStep && g.email !== (sent?.email ?? email.trim().toLowerCase())) {
      return setErr(`That Google account is ${g.email}, not ${sent?.email ?? email}. Choose the Google account for that email, or press Change email.`)
    }
    setGoogle(g); setEmail(g.email)
    if (!name.trim() && g.name) setName(g.name)
    if (!photo) void pictureToPhoto(g.picture, squareImage).then((p) => { if (p) setPhoto((cur) => cur ?? p) })
    if (fromCodeStep) { setSent(null); setCode(''); void send(undefined, g) }
  }
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setErr(null)
    if (sent) {
      if (code.length !== 6) return setErr('Enter the 6-digit code from the email.')
      return send({ code })
    }
    if (tab === 'signup') {
      const bad = !name.trim() ? 'Please enter your name.'
        : usernameProblem(username) ?? (!emailOk(email) ? 'Please enter a valid email address.' : null)
          ?? birthdayProblem(birthday) ?? passwordProblem(password) ?? (password !== confirm ? 'The two passwords don’t match.' : null)
          // no email codes on this server, so they have to use google
          ?? (!google && ids?.emailCodes === false ? 'Please verify your email with Google first. Press Verify email with Google under the email.' : null)
      if (bad) return setErr(bad)
    } else if (!email || !password) return setErr('Please enter your username or email, and your password.')
    return send()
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
      <div className="segmented auth-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'login'} className={tab === 'login' ? 'on' : ''} onClick={() => go('login')}>Log in</button>
        <button type="button" role="tab" aria-selected={tab === 'signup'} className={tab === 'signup' ? 'on' : ''} onClick={() => go('signup')}>Sign up</button>
      </div>
      {forgot && tab === 'login' ? <ForgotPassword start={email} remember={remember} onDone={onDone} onCancel={() => setForgot(false)} /> : <form className="auth-form" onSubmit={submit} noValidate>
        {sent ? (
          <>
            <CodeStep sent={sent} code={code} setCode={setCode} busy={busy}
              onResend={() => { setErr(null); void send({ resend: true }) }} onBack={() => { setSent(null); setCode(''); setErr(null) }} />
            {canGoogle && (
              <button type="button" className="btn btn-social btn-google" disabled={busy} onClick={() => void verifyGoogle(true)}>
                <ProviderLogo provider="google" size={18} /><span>Verify with Google instead</span>
              </button>
            )}
          </>
        ) : (
          <>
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
                readOnly={tab === 'signup' && Boolean(google)} className={tab === 'signup' && google ? 'verified' : undefined}
                placeholder={tab === 'signup' ? 'you@example.com' : 'username or you@example.com'} autoFocus={tab === 'login'} />
            </label>
            {canGoogle && (google ? (
              <div className="email-verified">
                <span><Check size={14} /> Verified with Google</span>
                <button type="button" className="link-btn muted" onClick={() => { setGoogle(null); setErr(null) }}>Use a different email</button>
              </div>
            ) : (
              <div className="email-verify">
                <button type="button" className="btn btn-social btn-google" disabled={busy} onClick={() => void verifyGoogle()}>
                  <ProviderLogo provider="google" size={16} /><span>Verify email with Google</span>
                </button>
                <small className="muted">Sign in to the Google account for this email to prove it’s yours, with no code to wait for.</small>
              </div>
            ))}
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
                <button type="button" className="link-btn" onClick={() => { setForgot(true); setErr(null) }}>Forgot password?</button>
              </div>
            )}
          </>
        )}
        {err && <p className="form-error" role="alert">{err}</p>}
        <button className="btn btn-accent auth-submit" disabled={busy}>{busy ? 'One moment…' : sent ? (tab === 'signup' ? 'Verify and create account' : 'Verify and log in') : tab === 'signup' ? 'Create account' : 'Log in'}</button>
      </form>}
      {!sent && !forgot && <SocialButtons remember={remember} onDone={onDone} onPending={setPending} />}
      <p className="muted small auth-switch">
        {tab === 'login' ? <>New to DearIvy? <button type="button" className="link-btn" onClick={() => go('signup')}>Create an account</button></>
          : <>Already have an account? <button type="button" className="link-btn" onClick={() => go('login')}>Log in</button></>}
      </p>
    </div>
  )
}
