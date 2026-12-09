import { useEffect, useState, type FormEvent } from 'react'
import { ageFrom, birthdayProblem, emailOk, finishSocialSignUp, socialProviders, socialSignIn, usernameProblem, type SocialPending, type User } from '../data/authApi'
import { PROVIDER_NAME, PROVIDERS, type Provider, type ProviderIds } from '../data/providers'
import { squareImage } from '../lib/image'
import { pictureToPhoto, preloadSocial, socialAvailable, socialCredential } from '../lib/socialSignIn'
import { PhotoPicker } from './AuthForms'
import { GoogleLogo } from './ClassroomBrowser'

export function FacebookLogo({ size = 18 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <circle cx="12" cy="12" r="12" fill="#0866FF" />
      <path fill="#fff" d="M15.6 15.47 16.13 12H12.8V9.75c0-.95.47-1.88 1.96-1.88h1.51V4.92s-1.37-.23-2.68-.23c-2.74 0-4.53 1.66-4.53 4.66V12H6.02v3.47h3.04V24a12.1 12.1 0 0 0 3.74 0v-8.53h2.8z" />
    </svg>
  )
}

export const ProviderLogo = ({ provider, size }: { provider: Provider; size?: number }) =>
  provider === 'google' ? <GoogleLogo size={size} /> : <FacebookLogo size={size} />

/** The social sign-ins that are switched on for this site (none in the desktop app or offline). */
export function useProviders(): ProviderIds | null {
  const [ids, setIds] = useState<ProviderIds | null>(null)
  useEffect(() => {
    if (!socialAvailable()) return
    let live = true
    void socialProviders().then((x) => { if (live) { setIds(x); preloadSocial(x) } })
    return () => { live = false }
  }, [])
  return ids
}

/** "Continue with Google / Facebook". Logs straight in, or hands over a sign-up to finish. */
export function SocialButtons({ remember, onDone, onPending }: { remember: boolean; onDone: (u: User) => void; onPending: (p: SocialPending) => void }) {
  const ids = useProviders()
  const [busy, setBusy] = useState<Provider | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const on = ids ? PROVIDERS.filter((p) => ids[p]) : []
  if (!ids || !on.length) return null

  const go = async (p: Provider) => {
    setErr(null); setBusy(p)
    try {
      const r = await socialSignIn(await socialCredential(p, ids), remember)
      if ('ticket' in r) onPending(r); else onDone(r)
    } catch (x) { setErr((x as Error).message) } finally { setBusy(null) }
  }

  return (
    <div className="social">
      {on.map((p) => (
        <button key={p} type="button" className={`btn btn-social btn-${p}`} disabled={busy !== null} onClick={() => void go(p)}>
          <ProviderLogo provider={p} size={18} />
          <span>{busy === p ? `Waiting for ${PROVIDER_NAME[p]}…` : `Continue with ${PROVIDER_NAME[p]}`}</span>
        </button>
      ))}
      {err && <p className="form-error" role="alert">{err}</p>}
      <p className="social-or" aria-hidden="true"><span>or</span></p>
    </div>
  )
}

const today = () => new Date().toISOString().slice(0, 10)

/** After a first Google or Facebook sign-in: the details DearIvy needs that the provider doesn't share. */
export function FinishSignUp({ pending, onDone, onCancel }: { pending: SocialPending; onDone: (u: User) => void; onCancel: () => void }) {
  const { profile } = pending
  const via = PROVIDER_NAME[profile.provider]
  const [name, setName] = useState(profile.name)
  const [username, setUsername] = useState(() => (profile.email?.split('@')[0] ?? '').toLowerCase().replace(/[^a-z0-9._]/g, '').replace(/^[._]+|[._]+$/g, '').slice(0, 20))
  const [email, setEmail] = useState(profile.email ?? '')
  const [birthday, setBirthday] = useState('')
  const [photo, setPhoto] = useState<string | null>(null)
  const [consent, setConsent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const emailFixed = profile.emailVerified && Boolean(profile.email)
  const minor = /^\d{4}-\d{2}-\d{2}$/.test(birthday) && ageFrom(birthday) < 18 && ageFrom(birthday) >= 13

  useEffect(() => {
    let live = true
    void pictureToPhoto(profile.picture, squareImage).then((p) => { if (live && p) setPhoto((cur) => cur ?? p) })
    return () => { live = false }
  }, [profile.picture])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setErr(null)
    const bad = !name.trim() ? 'Please enter your name.' : usernameProblem(username) ?? (!emailOk(email) ? 'Please enter a valid email address.' : null) ?? birthdayProblem(birthday)
    if (bad) return setErr(bad)
    setBusy(true)
    try { onDone(await finishSocialSignUp({ ticket: pending.ticket, name, username, email, birthday, photo, guardianConsent: consent && minor })) }
    catch (x) { setErr((x as Error).message) } finally { setBusy(false) }
  }

  return (
    <form className="auth-form" onSubmit={submit} noValidate>
      <p className="muted small auth-note"><ProviderLogo provider={profile.provider} size={14} /> Signed in with {via}. A few more details and your DearIvy account is ready.</p>
      <PhotoPicker name={name} photo={photo} set={setPhoto} />
      <label className="field"><span>Full name</span>
        <input autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" autoFocus={!name} />
      </label>
      <label className="field"><span>Username</span>
        <span className="at-input"><b aria-hidden="true">@</b>
          <input autoComplete="username" value={username} maxLength={20} placeholder="e.g. ivy.learner" autoFocus={Boolean(name)}
            onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9._]/g, ''))} />
        </span>
      </label>
      <label className="field"><span>Email</span>
        <input type="email" autoCapitalize="none" autoComplete="email" value={email} readOnly={emailFixed} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
      </label>
      <label className="field"><span>Birthday</span>
        <input type="date" autoComplete="bday" value={birthday} max={today()} min="1900-01-01" onChange={(e) => setBirthday(e.target.value)} />
      </label>
      {minor && (
        <label className="check"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
          <span>My parent or guardian agrees to DearIvy storing my study records.</span></label>
      )}
      {err && <p className="form-error" role="alert">{err}</p>}
      <button className="btn btn-accent auth-submit" disabled={busy}>{busy ? 'One moment…' : 'Create account'}</button>
      <p className="muted small auth-switch"><button type="button" className="link-btn" onClick={onCancel}>Back</button></p>
    </form>
  )
}
