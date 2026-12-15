import { useEffect, useState, type FormEvent } from 'react'
import { AuthForms, Avatar, PhotoPicker } from '../components/AuthForms'
import { IvyMark } from '../components/IvyMark'
import { ageFrom, changePassword, checkPassword, connectLogin, deleteAccount, disconnectLogin, exportData, logOut, passwordProblem, saveProfile, updateUser, type User } from '../data/authApi'
import { PROVIDER_NAME, PROVIDERS, type Provider } from '../data/providers'
import { ProviderLogo, useProviders } from '../components/SocialSignIn'
import { socialCredential } from '../lib/socialSignIn'
import { freshLink, myPlaylists, spotifyAvailability, startSpotifyLink, type SpotifyPlaylist } from '../lib/spotifyAuth'
import type { SpotifyFull } from '../lib/spotifyPlayer'
import { ClassroomBrowser, GoogleLogo } from '../components/ClassroomBrowser'
import { clearLibrary } from '../data/library'
import { connectGoogle, disconnectGoogle, googleAvailability, preloadGoogle } from '../lib/googleClassroom'

const longDate = (iso: string) => new Date(iso.length === 10 ? `${iso}T12:00:00` : iso).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })
const monthYear = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })

interface Props {
  user: User | null
  setUser: (u: User | null) => void
  onAlert: (on: boolean) => void
  /** Resets one topic's learning progress, or every topic's when topic is null. */
  onReset: (topic: string | null) => void
  topics: string[]
  spotifyUrl: string | null
  onPlaySpotify: (url: string | null) => void
  spotifyNotice: string | null
  spotifyFull: SpotifyFull
  exportExtra: () => Record<string, unknown>
}

/** Account: sign in or up, the profile (photo, name, birthday), connections, password, data and the destructive actions. */
export function Account({ user, setUser, onAlert, onReset, topics, spotifyUrl, onPlaySpotify, spotifyNotice, spotifyFull, exportExtra }: Props) {
  if (!user) {
    return (
      <div className="account">
        <p className="muted account-intro">Log in or create an account to keep your profile, connect Spotify and Google Classroom, and get your study records back on another visit.</p>
        <AuthForms onDone={setUser} />
        <ResetRow user={null} topics={topics} onAlert={onAlert} onReset={onReset} />
        <p className="muted small account-note legal-links"><a href="/privacy" target="_blank" rel="noopener">Privacy Policy</a> · <a href="/terms" target="_blank" rel="noopener">Terms of Service</a></p>
      </div>
    )
  }
  return (
    <div className="account">
      <Profile user={user} setUser={setUser} />
      <p className="section-label">Connections</p>
      <SpotifyConnection user={user} setUser={setUser} spotifyUrl={spotifyUrl} onPlay={onPlaySpotify} notice={spotifyNotice} full={spotifyFull} />
      <GoogleConnection user={user} setUser={setUser} />
      <p className="section-label">Security</p>
      <PasswordRow user={user} setUser={setUser} />
      <SignInMethods user={user} setUser={setUser} />
      <div className="panel-actions">
        <button className="btn btn-ghost" onClick={() => exportData(user, exportExtra())}>Download my data</button>
        <button className="btn btn-ghost" onClick={() => { logOut(); setUser(null) }}>Log out</button>
      </div>
      <ResetRow user={user} topics={topics} onAlert={onAlert} onReset={onReset} />
      <DeleteRow user={user} onAlert={onAlert} onDeleted={() => setUser(null)} />
      <p className="muted small account-note legal-links"><a href="/privacy" target="_blank" rel="noopener">Privacy Policy</a> · <a href="/terms" target="_blank" rel="noopener">Terms of Service</a></p>
    </div>
  )
}

function Profile({ user, setUser }: { user: User; setUser: (u: User) => void }) {
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(user.name)
  const [username, setUsername] = useState(user.username)
  const [birthday, setBirthday] = useState(user.birthday)
  const [photo, setPhoto] = useState(user.photo)
  const [consent, setConsent] = useState(user.guardianConsent)
  const [err, setErr] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const open = () => { setName(user.name); setUsername(user.username); setBirthday(user.birthday); setPhoto(user.photo); setConsent(user.guardianConsent); setErr(null); setEditing(true) }
  const minor = /^\d{4}-\d{2}-\d{2}$/.test(birthday) && ageFrom(birthday) < 18
  const save = async (e: FormEvent) => {
    e.preventDefault()
    setErr(null)
    setSaving(true)
    try { setUser(await saveProfile({ name, username, birthday, photo, guardianConsent: consent })); setEditing(false) } catch (x) { setErr((x as Error).message) } finally { setSaving(false) }
  }

  if (editing) {
    return (
      <form className="profile-edit" onSubmit={save} noValidate>
        <PhotoPicker name={name} photo={photo} set={setPhoto} size={76} />
        <div className="field-row">
          <label className="field"><span>Full name</span><input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" autoFocus /></label>
          <label className="field"><span>Username</span>
            <span className="at-input"><b aria-hidden="true">@</b><input value={username} maxLength={20} autoComplete="username" placeholder="e.g. ivy.learner"
              onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9._]/g, ''))} /></span>
          </label>
        </div>
        <div className="field-row">
          <label className="field"><span>Birthday</span><input type="date" value={birthday} max={new Date().toISOString().slice(0, 10)} min="1900-01-01" onChange={(e) => setBirthday(e.target.value)} /></label>
        </div>
        {minor && (
          <label className="check"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            <span>My parent or guardian agrees to DearIvy storing my study records.</span></label>
        )}
        {err && <p className="form-error" role="alert">{err}</p>}
        <div className="panel-actions">
          <button className="btn btn-accent sm" disabled={saving}>{saving ? 'Saving…' : 'Save changes'}</button>
          <button type="button" className="btn btn-ghost sm" onClick={() => setEditing(false)}>Cancel</button>
        </div>
      </form>
    )
  }
  return (
    <>
      <div className="profile-head">
        <Avatar name={user.name} photo={user.photo} size={72} />
        <div>
          <strong className="display">{user.name}</strong>
          <small>{user.username ? `@${user.username}` : 'No username yet'} · Member since {monthYear(user.joined)}</small>
        </div>
        <button className="btn btn-ghost sm" onClick={open}>Edit profile</button>
      </div>
      <dl className="facts">
        <div><dt>Username</dt><dd>{user.username ? `@${user.username}` : <button className="link-btn" onClick={open}>Choose a username</button>}</dd></div>
        <div><dt>Email</dt><dd>{user.email}</dd></div>
        <div><dt>Birthday</dt><dd>{longDate(user.birthday)}</dd></div>
        <div><dt>Age</dt><dd>{ageFrom(user.birthday)}</dd></div>
      </dl>
      {ageFrom(user.birthday) < 18 && <p className="muted small account-note">Learners under 18 need a parent or guardian’s consent before their study records are stored. Consent given.</p>}
    </>
  )
}

const availabilityText = {
  'no-client-id': 'Spotify linking isn’t switched on for this copy of DearIvy yet. You can still paste a playlist link in Settings.',
  desktop: 'Spotify can only be linked in the browser version at dearivy.site. A playlist link pasted in Settings works here too.',
  localhost: 'Open DearIvy at 127.0.0.1 instead of localhost to link Spotify, because Spotify only accepts that address.',
  insecure: 'Spotify can only be linked from dearivy.site, or from 127.0.0.1 on the computer running DearIvy, because Spotify needs a secure address.',
} as const

type Sort = 'spotify' | 'name' | 'songs'
const sorts: [Sort, string][] = [['spotify', 'Recent'], ['name', 'A–Z'], ['songs', 'Most songs']]
const fullText = { off: null, connecting: 'Getting Spotify ready…', ready: 'Full songs play right here in DearIvy.', 'premium-needed': null, reconnect: null, error: null } as const

function SpotifyConnection({ user, setUser, spotifyUrl, onPlay, notice, full }: { user: User; setUser: (u: User) => void; spotifyUrl: string | null; onPlay: (u: string | null) => void; notice: string | null; full: SpotifyFull }) {
  const link = user.spotify
  const avail = spotifyAvailability()
  const [lists, setLists] = useState<SpotifyPlaylist[] | null>(null)
  const [err, setErr] = useState<string | null>(notice)
  const [busy, setBusy] = useState(false)
  const [sort, setSort] = useState<Sort>(() => (localStorage.getItem('dearivy.playlistSort') as Sort | null) ?? 'spotify')
  const pickSort = (s: Sort) => { setSort(s); localStorage.setItem('dearivy.playlistSort', s) }
  const shown = lists && (sort === 'name' ? [...lists].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
    : sort === 'songs' ? [...lists].sort((a, b) => (b.count ?? -1) - (a.count ?? -1)) : lists)

  useEffect(() => {
    if (!link) { setLists(null); return }
    let live = true
    ;(async () => {
      try {
        const fresh = await freshLink(link)
        if (fresh !== link) setUser(updateUser(user.id, { spotify: fresh }))
        const ls = await myPlaylists(fresh.accessToken)
        if (live) setLists(ls)
      } catch (x) { if (live) setErr((x as Error).message) }
    })()
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [link?.id])

  const connect = async () => { setBusy(true); setErr(null); try { await startSpotifyLink(user.id) } catch { setBusy(false); setErr('Spotify could not be opened. Please try again.') } }
  const disconnect = () => {
    if (lists?.some((l) => l.url === spotifyUrl)) onPlay(null)
    setUser(updateUser(user.id, { spotify: null }))
    setLists(null); setErr(null)
  }

  return (
    <div className="connection">
      <div className="toggle-row conn-row">
        <span className="conn-logo" aria-hidden="true"><SpotifyLogo /></span>
        <div>
          <span>Spotify</span>
          <small>{link ? <>Connected as <b>{link.name}</b> since {longDate(link.connectedAt)}. {fullText[full.status] ?? full.message}</>
            : avail === 'ready' ? 'Link your Spotify account to play your own playlists while you study. Free accounts work too.'
              : availabilityText[avail]}</small>
        </div>
        {link && full.status === 'reconnect' && <button className="btn btn-spotify sm" disabled={busy} onClick={() => void connect()}>Reconnect</button>}
        {link ? <button className="btn btn-ghost sm" onClick={disconnect}>Disconnect</button>
          : <button className="btn btn-spotify sm" disabled={avail !== 'ready' || busy} onClick={() => void connect()}>{busy ? 'Opening Spotify…' : 'Connect'}</button>}
      </div>
      {err && <p className="form-error" role="alert">{err}</p>}
      {link && (
        <div className="playlists">
          <div className="playlists-head">
            <p className="muted small">{lists === null ? 'Loading your playlists…' : lists.length ? 'Pick a playlist to play it in the music player.' : 'You don’t have any playlists on Spotify yet.'}</p>
            {lists && lists.length > 1 && (
              <div className="segmented sort" role="radiogroup" aria-label="Sort playlists">
                {sorts.map(([v, t]) => <button key={v} role="radio" aria-checked={sort === v} className={sort === v ? 'on' : ''} onClick={() => pickSort(v)}>{t}</button>)}
              </div>
            )}
          </div>
          {shown && shown.length > 0 && (
            <div className="playlist-grid">
              {shown.map((l) => (
                <button key={l.id} className={`playlist ${spotifyUrl === l.url ? 'on' : ''}`} aria-pressed={spotifyUrl === l.url} onClick={() => onPlay(l.url)} title={l.name}>
                  {l.image ? <img src={l.image} alt="" loading="lazy" /> : <span className="playlist-blank"><SpotifyLogo /></span>}
                  <span className="playlist-name">{l.name}</span>
                  <small>{spotifyUrl === l.url ? 'In your music player' : l.count !== null ? `${l.count} songs` : l.owner}</small>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

const googleText = {
  'no-client-id': 'Google Classroom linking isn’t switched on for this copy of DearIvy yet. You can still upload files under Notes & cards.',
  desktop: 'Google Classroom can only be linked in the browser version at dearivy.site. Uploading files under Notes & cards works here too.',
} as const

/** Account > Connections > Google Classroom: sign in with Google, then browse classes and import their files. */
export function GoogleConnection({ user, setUser }: { user: User; setUser: (u: User) => void }) {
  const link = user.google ?? null
  const avail = googleAvailability()
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // The class list can get long, so students can fold it away; the choice is remembered on this device.
  const [showClasses, setShowClasses] = useState(() => localStorage.getItem('dearivy.showClasses') !== '0')
  const pickShow = (on: boolean) => { setShowClasses(on); localStorage.setItem('dearivy.showClasses', on ? '1' : '0') }
  useEffect(preloadGoogle, [])

  const connect = async () => {
    setBusy(true); setErr(null)
    try { setUser(updateUser(user.id, { google: await connectGoogle() })) } catch (x) { setErr((x as Error).message) } finally { setBusy(false) }
  }
  const disconnect = () => { if (link) disconnectGoogle(link); setUser(updateUser(user.id, { google: null })); setErr(null) }

  return (
    <div className="connection">
      <div className="toggle-row conn-row">
        <span className="conn-logo google" aria-hidden="true"><GoogleLogo size={22} /></span>
        <div>
          <span>Google Classroom</span>
          <small>{link ? <>Connected as <b>{link.email || link.name}</b> since {longDate(link.connectedAt)}. Files you import stay yours to remove at any time.</>
            : avail === 'ready' ? 'Sign in with your school Google account to bring your classes’ slides, docs and PDFs into DearIvy. Read-only: DearIvy never changes or hands in anything.'
              : googleText[avail]}</small>
        </div>
        {link ? <button className="btn btn-ghost sm" onClick={disconnect}>Disconnect</button>
          : <button className="btn btn-google sm" disabled={avail !== 'ready' || busy} onClick={() => void connect()}>{busy ? 'Waiting for Google…' : 'Connect'}</button>}
      </div>
      {!link && avail === 'ready' && <p className="muted small account-note">Google may show a “Google hasn’t verified this app” screen while DearIvy waits for Google’s review. Choose <b>Advanced</b>, then <b>Go to DearIvy</b> to carry on.</p>}
      {err && <p className="form-error" role="alert">{err}</p>}
      {link && (
        <div className="toggle-row classes-toggle">
          <div><span>Show classes</span><small>{showClasses ? 'Your classes and their files are listed below.' : 'Your classes are hidden. Turn this on to browse and import files.'}</small></div>
          <button className={`toggle ${showClasses ? 'on' : ''}`} role="switch" aria-checked={showClasses} aria-label="Show classes" onClick={() => pickShow(!showClasses)}><span /></button>
        </div>
      )}
      {link && showClasses && <ClassroomBrowser user={user} setUser={setUser} />}
    </div>
  )
}

function SpotifyLogo() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true">
      <path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm4.6 14.4a.62.62 0 0 1-.86.2c-2.35-1.43-5.3-1.76-8.79-.96a.62.62 0 1 1-.28-1.21c3.81-.87 7.09-.5 9.73 1.12.3.18.39.56.2.85zm1.22-2.73a.78.78 0 0 1-1.07.26c-2.69-1.65-6.79-2.13-9.97-1.17a.78.78 0 1 1-.45-1.49c3.63-1.1 8.15-.57 11.24 1.33.37.22.48.7.25 1.07zm.1-2.84C14.7 8.92 9.37 8.75 6.29 9.68a.94.94 0 1 1-.54-1.8c3.53-1.07 9.41-.86 13.13 1.35a.94.94 0 0 1-.96 1.6z" />
    </svg>
  )
}

/** Account > Security: the Google accounts that can log in to this one. */
function SignInMethods({ user, setUser }: { user: User; setUser: (u: User) => void }) {
  const ids = useProviders()
  const [busy, setBusy] = useState<Provider | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const linked = user.logins ?? []
  const shown = PROVIDERS.filter((p) => linked.includes(p) || ids?.[p])
  if (!shown.length) return null
  const noPassword = user.hasPassword === false

  const run = async (p: Provider, f: () => Promise<User>) => {
    setErr(null); setBusy(p)
    try { setUser(await f()) } catch (x) { setErr((x as Error).message) } finally { setBusy(null) }
  }
  return (
    <>
      {shown.map((p) => {
        const on = linked.includes(p)
        const last = on && noPassword && linked.length <= 1
        return (
          <div key={p} className="toggle-row conn-row">
            <span className={`conn-logo ${p}`} aria-hidden="true"><ProviderLogo provider={p} size={20} /></span>
            <div>
              <span>Sign in with {PROVIDER_NAME[p]}</span>
              <small>{on ? (last ? `This is how you log in. Set a password above before disconnecting ${PROVIDER_NAME[p]}.` : `You can log in with your ${PROVIDER_NAME[p]} account.`)
                : `Connect your ${PROVIDER_NAME[p]} account to log in with it next time.`}</small>
            </div>
            {on ? <button className="btn btn-ghost sm" disabled={busy !== null || last} onClick={() => void run(p, () => disconnectLogin(p))}>{busy === p ? 'One moment…' : 'Disconnect'}</button>
              : <button className="btn btn-ghost sm" disabled={busy !== null || !ids} onClick={() => void run(p, async () => connectLogin(await socialCredential(p, ids!)))}>{busy === p ? `Waiting for ${PROVIDER_NAME[p]}…` : 'Connect'}</button>}
          </div>
        )
      })}
      {err && <p className="form-error" role="alert">{err}</p>}
    </>
  )
}

function PasswordRow({ user, setUser }: { user: User; setUser: (u: User) => void }) {
  // Accounts made with Google start without a password and can add one.
  const first = user.hasPassword === false
  const [open, setOpen] = useState(false)
  const [cur, setCur] = useState('')
  const [next, setNext] = useState('')
  const [again, setAgain] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const [busy, setBusy] = useState(false)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const bad = passwordProblem(next) ?? (next !== again ? 'The two new passwords don’t match.' : null)
    if (bad) return setErr(bad)
    setBusy(true); setErr(null)
    try {
      const u = await changePassword(user.id, first ? '' : cur, next)
      if (u) setUser(u)
      setDone(true); setOpen(false); setCur(''); setNext(''); setAgain('')
    } catch (x) { setErr((x as Error).message) } finally { setBusy(false) }
  }
  return (
    <>
      <div className="toggle-row">
        <div><span>Password</span><small>{done ? 'Your password was saved.' : first ? 'You log in with Google. Add a password to also log in with your username or email.' : 'Change the password you use to log in.'}</small></div>
        {!open && <button className="btn btn-ghost sm" onClick={() => { setOpen(true); setDone(false); setErr(null) }}>{first ? 'Set…' : 'Change…'}</button>}
      </div>
      {open && (
        <form className="pw-form" onSubmit={submit} noValidate>
          <input type="text" autoComplete="username" value={user.email} readOnly hidden />
          {!first && <label className="field"><span>Current password</span><input type="password" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} autoFocus /></label>}
          <div className="field-row">
            <label className="field"><span>New password</span><input type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} /></label>
            <label className="field"><span>New password again</span><input type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} /></label>
          </div>
          {err && <p className="form-error" role="alert">{err}</p>}
          <div className="panel-actions">
            <button className="btn btn-accent sm" disabled={busy}>{first ? 'Set password' : 'Update password'}</button>
            <button type="button" className="btn btn-ghost sm" onClick={() => setOpen(false)}>Cancel</button>
          </div>
        </form>
      )}
    </>
  )
}

/**
 * Topic reset (Section 4.5.7 and 4.6.7, FR16): set apart from the routine controls. The student picks a topic
 * (or every topic), types its name to confirm and, if the account has a password, enters it again.
 */
function ResetRow({ user, topics, onAlert, onReset }: { user: User | null; topics: string[]; onAlert: (on: boolean) => void; onReset: (topic: string | null) => void }) {
  const ALL = '\u0000all'
  const [confirm, setConfirm] = useState(false)
  const [which, setWhich] = useState(ALL)
  const [typed, setTyped] = useState('')
  const [pw, setPw] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<string | null>(null)
  const ask = (on: boolean) => { setConfirm(on); setTyped(''); setPw(''); setErr(null); setWhich(topics[0] ?? ALL); onAlert(on) }
  const all = which === ALL
  const word = all ? 'RESET' : which
  const needPw = Boolean(user?.hasPassword)
  const submit = async () => {
    setErr(null)
    if (needPw) {
      setBusy(true)
      try { await checkPassword(pw) } catch (e) { setErr((e as Error).message); setBusy(false); return }
      setBusy(false)
    }
    onReset(all ? null : which)
    setDone(all ? 'Every topic was reset' : `${which} was reset`)
    ask(false)
  }
  return (
    <>
      <div className="danger">
        <div>
          <strong>Reset learning progress</strong>
          <small>Sets a topic’s mastery back to the start, its cards to new and its study cards to pop up again. Your notes, cards and focus time stay.</small>
        </div>
        {!confirm && <button className="btn btn-ghost" onClick={() => ask(true)}>{done ?? 'Reset…'}</button>}
      </div>
      {confirm && (
        <form className="confirm" onSubmit={(e) => { e.preventDefault(); void submit() }}>
          <p><IvyMark mood="alert" size={18} /> Careful, this can’t be undone.</p>
          <label className="field">
            <span>Topic to reset</span>
            <select value={which} onChange={(e) => { setWhich(e.target.value); setTyped('') }}>
              {topics.map((t) => <option key={t} value={t}>{t}</option>)}
              <option value={ALL}>Every topic</option>
            </select>
          </label>
          <label className="field">
            <span>Type <strong>{word}</strong> to confirm</span>
            <input value={typed} onChange={(e) => setTyped(e.target.value)} aria-label={`Type ${word} to confirm`} autoFocus />
          </label>
          {needPw && (
            <label className="field">
              <span>Your password</span>
              <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" />
            </label>
          )}
          {err && <p className="form-error" role="alert">{err}</p>}
          <button className="btn btn-danger" disabled={busy || typed.trim() !== word || (needPw && !pw)}>{busy ? 'Checking…' : all ? 'Reset every topic' : 'Reset this topic'}</button>
          <button type="button" className="btn btn-ghost" onClick={() => ask(false)}>Cancel</button>
        </form>
      )}
    </>
  )
}

function DeleteRow({ user, onAlert, onDeleted }: { user: User; onAlert: (on: boolean) => void; onDeleted: () => void }) {
  const [confirm, setConfirm] = useState(false)
  const [pw, setPw] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const ask = (on: boolean) => { setConfirm(on); setPw(''); setErr(null); onAlert(on) }
  const noPassword = user.hasPassword === false
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    try { await deleteAccount(user.id, pw, noPassword ? pw : undefined); if (user.google) disconnectGoogle(user.google); await clearLibrary(user.id); onAlert(false); onDeleted() } catch (x) { setErr((x as Error).message) }
  }
  return (
    <>
      <div className="danger">
        <div>
          <strong>Delete account</strong>
          <small>Removes your profile, photo, notes and Spotify and Google links from DearIvy for good.</small>
        </div>
        {!confirm && <button className="btn btn-ghost" onClick={() => ask(true)}>Delete…</button>}
      </div>
      {confirm && (
        <form className="confirm" onSubmit={submit}>
          {noPassword ? <>
            <p><IvyMark mood="alert" size={18} /> This can’t be undone. Type <strong>DELETE</strong> to delete your account.</p>
            <input value={pw} onChange={(e) => setPw(e.target.value)} aria-label="Type DELETE to confirm" autoFocus />
          </> : <>
            <p><IvyMark mood="alert" size={18} /> This can’t be undone. Enter your password to delete your account.</p>
            <input type="text" autoComplete="username" value={user.email} readOnly hidden />
            <input type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} aria-label="Password" autoFocus />
          </>}
          <button className="btn btn-danger" disabled={noPassword ? pw !== 'DELETE' : !pw}>Delete account</button>
          <button type="button" className="btn btn-ghost" onClick={() => ask(false)}>Cancel</button>
          {err && <p className="form-error">{err}</p>}
        </form>
      )}
    </>
  )
}
