// Student accounts (the USER table in the ERD), kept on DearIvy's server (functions/api, a D1 database),
// so a student can log in on any device. This file talks to it:
//   signUp → POST /api/auth/signup   logIn → POST /api/auth/login   logOut → POST /api/auth/logout
//   refreshMe → GET /api/me   saveProfile → PATCH /api/me   changePassword → POST /api/me/password
//   deleteAccount → DELETE /api/me
//   socialProviders → GET /api/auth/providers   socialSignIn → POST /api/auth/social
//   finishSocialSignUp → POST /api/auth/social/finish
//   connectLogin → POST /api/me/logins   disconnectLogin → DELETE /api/me/logins/:provider
//   meRequest → /api/me/notes and /api/me/learner (used by library.ts and learnerSync.ts)
// The signed-in profile is cached on the device so the app opens instantly and works offline.
// Spotify and Google Classroom links stay on the device they were made on: each device holds its own
// tokens, because Spotify replaces a refresh token each time it is used.
// Passwords are never sent as typed: the app stretches each one into a password key first (see passwordKey).

import type { GoogleLink } from '../lib/googleClassroom'
import type { SocialCredential } from '../lib/socialSignIn'
import type { Provider, ProviderIds } from './providers'
import {
  ageFrom, birthdayProblem, CONSENT_NEEDED, emailOk, nameProblem, normEmail, normUsername, passwordProblem, usernameProblem,
} from './accountRules'

export { ageFrom, birthdayProblem, emailOk, MIN_PASSWORD, passwordProblem, usernameProblem } from './accountRules'

export interface SpotifyLink {
  id: string
  name: string
  image: string | null
  accessToken: string
  refreshToken: string
  expiresAt: number // ms since epoch
  connectedAt: string
  scopes?: string // what the student allowed; links made before full playback lack 'streaming'
}

export interface User {
  id: string
  name: string
  username: string // unique handle, lower case
  email: string
  birthday: string // YYYY-MM-DD
  photo: string | null // a small square JPEG data URL
  joined: string // ISO date
  guardianConsent: boolean
  hasPassword?: boolean // false for accounts made with Google until a password is set
  logins?: Provider[] // Google accounts that sign in to this one
  spotify: SpotifyLink | null // on this device only
  google?: GoogleLink | null // Google Classroom, on this device only
}

type Profile = Omit<User, 'spotify' | 'google'>
interface Links { spotify: SpotifyLink | null; google: GoogleLink | null }

const TOKEN = 'dearivy.token.v1'
const ME = 'dearivy.me.v1'
const LINKS = 'dearivy.links.v1'
// Before the server, accounts lived only in this browser. They move online the next time the student logs in.
const LEGACY_ACCOUNTS = 'dearivy.accounts.v1'
const LEGACY_SESSION = 'dearivy.session.v1'

// The web app calls its own site. The desktop app has no server of its own, so it calls the published one.
const onWeb = /^https?:$/.test(location.protocol) && location.hostname !== 'tauri.localhost'
const API = ((import.meta.env.VITE_API_BASE as string | undefined)?.trim() || (onWeb ? '' : 'https://dearivy.site')).replace(/\/$/, '') + '/api'

const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('')
const unhex = (s: string) => new Uint8Array(s.match(/../g)!.map((h) => parseInt(h, 16)))
const read = <T>(store: Storage, key: string): T | null => { try { return JSON.parse(store.getItem(key) ?? 'null') as T | null } catch { return null } }

async function pbkdf2(password: string, salt: Uint8Array<ArrayBuffer>): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits'])
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 210_000 }, key, 256))
}

/** Stretches a password into the key the server stores a salted hash of, so the password itself never leaves the device. */
const passwordKey = (password: string) => pbkdf2(password, new TextEncoder().encode('dearivy.site/password-key/v1'))

/** Compares two hex strings in constant time. */
const same = (a: string, b: string) => a.length === b.length && [...a].reduce((d, c, i) => d | (c.charCodeAt(0) ^ b.charCodeAt(i)), 0) === 0

class ApiError extends Error {
  status: number
  code?: string
  constructor(message: string, status: number, code?: string) { super(message); this.status = status; this.code = code }
}

const sessionStore = (): Storage | null => localStorage.getItem(TOKEN) ? localStorage : sessionStorage.getItem(TOKEN) ? sessionStorage : null
const token = () => sessionStore()?.getItem(TOKEN) ?? null

let endedListeners: (() => void)[] = []
/** Calls back when the server says this device's session is over (expired, or the password was changed elsewhere). */
export function onSessionEnded(cb: () => void) {
  endedListeners.push(cb)
  return () => { endedListeners = endedListeners.filter((x) => x !== cb) }
}

async function api<T>(path: string, method = 'GET', data?: unknown): Promise<T> {
  const t = token()
  let res: Response
  try {
    res = await fetch(API + path, {
      method,
      headers: { ...(data !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(t ? { Authorization: `Bearer ${t}` } : {}) },
      body: data !== undefined ? JSON.stringify(data) : undefined,
    })
  } catch { throw new ApiError('Can’t reach DearIvy right now. Check your connection and try again.', 0) }
  const out = (await res.json().catch(() => null)) as (T & { error?: string; code?: string }) | null
  if (!res.ok) {
    if (res.status === 401 && out?.code === 'signed_out' && t) { clearSession(); endedListeners.forEach((cb) => cb()) }
    throw new ApiError(out?.error ?? 'Something went wrong on DearIvy’s side. Please try again.', res.status, out?.code)
  }
  return out as T
}

/**
 * A signed-in request under /api/me, for the notes and learner model kept with the account
 * (src/data/library.ts, src/learning/learnerSync.ts). Gives back the response as it is, apart from an
 * ended session, which logs this device out as for any other call. null when no one is signed in here.
 */
export async function meRequest(path: string, init: RequestInit = {}): Promise<Response | null> {
  const t = token()
  if (!t) return null
  const res = await fetch(`${API}/me${path}`, { ...init, headers: { ...init.headers, Authorization: `Bearer ${t}` } })
  if (res.status === 401) {
    const out = (await res.clone().json().catch(() => null)) as { code?: string } | null
    if (out?.code === 'signed_out' && token() === t) { clearSession(); endedListeners.forEach((cb) => cb()) }
  }
  return res
}
export const notesRequest = (path: string, init?: RequestInit) => meRequest(`/notes${path}`, init)

function linksFor(id: string): Links {
  const all = read<Record<string, Links>>(localStorage, LINKS) ?? {}
  return { spotify: all[id]?.spotify ?? null, google: all[id]?.google ?? null }
}
function saveLinks(id: string, l: Links | null) {
  const all = read<Record<string, Links>>(localStorage, LINKS) ?? {}
  if (l) all[id] = l; else delete all[id]
  localStorage.setItem(LINKS, JSON.stringify(all))
}

const withLinks = (p: Profile): User => ({ ...p, ...linksFor(p.id) })

function startSession(t: string, me: Profile, remember: boolean) {
  clearSession()
  const store = remember ? localStorage : sessionStorage
  store.setItem(TOKEN, t)
  store.setItem(ME, JSON.stringify(me))
}
function clearSession() {
  for (const s of [localStorage, sessionStorage]) { s.removeItem(TOKEN); s.removeItem(ME) }
  localStorage.removeItem(LEGACY_SESSION)
  sessionStorage.removeItem(LEGACY_SESSION)
}
function cacheMe(me: Profile) { sessionStore()?.setItem(ME, JSON.stringify(me)) }

/** The signed-in student as last seen by the server, or null. */
export function currentUser(): User | null {
  const s = sessionStore()
  const me = s ? read<Profile>(s, ME) : null
  return me ? withLinks(me) : null
}

/** Asks the server for the latest profile (it may have changed on another device). Keeps the cached one when offline. */
export async function refreshMe(): Promise<User | null> {
  if (!token()) return null
  try {
    const { user } = await api<{ user: Profile }>('/me')
    cacheMe(user)
    return withLinks(user)
  } catch (e) {
    return (e as ApiError).status === 401 ? null : currentUser()
  }
}

// ---- Accounts made in this browser before the server existed ----

interface Legacy extends Profile { salt: string; hash: string; spotify?: SpotifyLink | null; google?: GoogleLink | null }
const legacyAccounts = () => read<Legacy[]>(localStorage, LEGACY_ACCOUNTS) ?? []

/** The account that was signed in on this device before accounts moved online, if it hasn't been moved yet. */
export function accountToMove(): { email: string; username: string } | null {
  const id = localStorage.getItem(LEGACY_SESSION) ?? sessionStorage.getItem(LEGACY_SESSION)
  const u = legacyAccounts().find((x) => x.id === id)
  return u ? { email: u.email, username: u.username ?? '' } : null
}

/** If the log-in matches an account saved only in this browser, moves it to the server with the same id. */
async function moveLegacy(login: string, password: string, key: string, remember: boolean, code?: Code): Promise<User | CodeSent | null> {
  const k = normEmail(login).replace(/^@/, '')
  const all = legacyAccounts()
  const u = all.find((x) => (k.includes('@') ? x.email === k : x.username === k))
  if (!u || !same(await pbkdf2(password, unhex(u.salt)), u.hash)) return null
  // Accounts from before usernames existed get one made from their email; it can be changed in Account.
  const base = (u.email.split('@')[0].replace(/[^a-z0-9._]/g, '').replace(/^[._]+|[._]+$/g, '') || 'learner').slice(0, 14).padEnd(3, '0')
  const tryNames = u.username ? [u.username] : [base, ...Array.from({ length: 4 }, () => `${base}${Math.floor(Math.random() * 900000 + 100000)}`)]
  let res: { token: string; user: Profile } | null = null
  for (const username of tryNames) {
    try {
      const r = await api<{ token: string; user: Profile } | CodeSent>('/auth/signup', 'POST', {
        name: u.name, username, email: u.email, birthday: u.birthday, photo: u.photo, guardianConsent: u.guardianConsent,
        key, remember, legacy: { id: u.id, joined: u.joined }, ...code,
      })
      if ('codeSent' in r) return r
      res = r
      break
    } catch (e) {
      if ((e as ApiError).code !== 'username_taken' || u.username) throw e
    }
  }
  if (!res) throw new Error('Your account couldn’t be moved online. Please try again.')
  saveLinks(u.id, { spotify: u.spotify ?? null, google: u.google ?? null })
  localStorage.setItem(LEGACY_ACCOUNTS, JSON.stringify(all.filter((x) => x.id !== u.id)))
  startSession(res.token, res.user, remember)
  return withLinks(res.user)
}

// ---- Account actions ----

export interface SignUp { name: string; username: string; email: string; password: string; birthday: string; photo: string | null; guardianConsent: boolean }

/** The server emailed a 6-digit code; the same request goes again with it. wait is the seconds before another can be sent. */
export interface CodeSent { codeSent: true; email: string; wait: number }
/** The code the student typed, or a request for a new one. */
export interface Code { code?: string; resend?: boolean }

// email verified with google, so no code needed
export interface GoogleVerified { provider: Provider; token: string; email: string; name: string; picture: string | null }

// asks the server to check the google account before sign-up
export async function verifyEmailWithGoogle(c: SocialCredential): Promise<GoogleVerified> {
  const r = await api<{ provider: Provider; email: string; name: string; picture: string | null }>('/auth/verify-google', 'POST', c)
  return { ...r, token: c.token }
}

export async function signUp(f: SignUp, code?: Code, google?: GoogleVerified | null): Promise<User | CodeSent> {
  const bad = nameProblem(f.name) ?? (emailOk(f.email) ? null : 'Please enter a valid email address.')
    ?? usernameProblem(f.username) ?? birthdayProblem(f.birthday) ?? passwordProblem(f.password)
  if (bad) throw new Error(bad)
  if (ageFrom(f.birthday) < 18 && !f.guardianConsent) throw new Error(CONSENT_NEEDED)
  const r = await api<{ token: string; user: Profile } | CodeSent>('/auth/signup', 'POST', {
    name: f.name.trim(), username: normUsername(f.username), email: normEmail(f.email), birthday: f.birthday, photo: f.photo,
    guardianConsent: f.guardianConsent, key: await passwordKey(f.password), remember: true, ...code,
    ...(google ? { verify: { provider: google.provider, token: google.token } } : {}),
  })
  if ('codeSent' in r) return r
  startSession(r.token, r.user, true)
  return withLinks(r.user)
}

/** Logs in with either the email or the username. */
export async function logIn(login: string, password: string, remember: boolean, code?: Code): Promise<User | CodeSent> {
  const key = await passwordKey(password)
  try {
    const { token: t, user } = await api<{ token: string; user: Profile }>('/auth/login', 'POST', { login: login.trim(), key, remember })
    startSession(t, user, remember)
    return withLinks(user)
  } catch (e) {
    if ((e as ApiError).code === 'no_match') { const moved = await moveLegacy(login, password, key, remember, code); if (moved) return moved }
    throw e
  }
}

export function logOut() {
  const t = token()
  if (t) void fetch(`${API}/auth/logout`, { method: 'POST', headers: { Authorization: `Bearer ${t}` } }).catch(() => {})
  clearSession()
}

export type ProfilePatch = Partial<Pick<User, 'name' | 'username' | 'birthday' | 'photo' | 'guardianConsent'>>

/** Saves profile changes on the server. */
export async function saveProfile(patch: ProfilePatch): Promise<User> {
  if (patch.name !== undefined) { const bad = nameProblem(patch.name); if (bad) throw new Error(bad) }
  if (patch.username !== undefined) { const bad = usernameProblem(patch.username); if (bad) throw new Error(bad) }
  if (patch.birthday !== undefined) { const bad = birthdayProblem(patch.birthday); if (bad) throw new Error(bad) }
  const { user } = await api<{ user: Profile }>('/me', 'PATCH', patch)
  cacheMe(user)
  return withLinks(user)
}

export type LinkPatch = Partial<Links>

/** Connects or disconnects Spotify or Google Classroom on this device. */
export function updateUser(id: string, patch: LinkPatch): User {
  const me = currentUser()
  if (!me || me.id !== id) throw new Error('Please log in again, then connect it from Account.')
  const next = { ...linksFor(id), ...patch }
  saveLinks(id, next)
  return { ...me, ...next }
}

/** Changes the password, or sets a first one (current is then empty) for an account made with Google. */
export async function changePassword(_id: string, current: string, next: string): Promise<User | null> {
  const bad = passwordProblem(next)
  if (bad) throw new Error(bad)
  const r = await api<{ user?: Profile }>('/me/password', 'POST', { key: current ? await passwordKey(current) : undefined, next: await passwordKey(next) })
  if (!r.user) return null
  cacheMe(r.user)
  return withLinks(r.user)
}

/** Checks the student's password again before a destructive step (a reset of learning progress). */
export async function checkPassword(password: string): Promise<void> {
  await api('/me/password/check', 'POST', { key: await passwordKey(password) })
}

/** Forgot password, step 1: emails a code to the address, if an account has it. */
export async function sendResetCode(email: string): Promise<CodeSent> {
  if (!emailOk(email)) throw new Error('Please enter the email you signed up with.')
  return api<CodeSent>('/auth/reset', 'POST', { email: normEmail(email) })
}

/** Forgot password, step 2: the emailed code and a new password. Ends every other session and logs in here. */
export async function resetPassword(email: string, code: string, next: string, remember: boolean): Promise<User> {
  const bad = passwordProblem(next)
  if (bad) throw new Error(bad)
  const { token: t, user } = await api<{ token: string; user: Profile }>('/auth/reset', 'POST', { email: normEmail(email), code, next: await passwordKey(next), remember })
  startSession(t, user, remember)
  return withLinks(user)
}

/** Deletes the account. Accounts with a password confirm with it; others pass confirm 'DELETE'. */
export async function deleteAccount(id: string, password: string, confirm?: string): Promise<void> {
  await api('/me', 'DELETE', confirm ? { confirm } : { key: await passwordKey(password) })
  saveLinks(id, null)
  clearSession()
}

// ---- Google ----

// providers + whether the server can send email codes
export type Providers = ProviderIds & { emailCodes?: boolean }
let providersCache: Promise<Providers> | null = null
/** Which social sign-ins are switched on. Offline or on an older server, none are. */
export function socialProviders(): Promise<Providers> {
  providersCache ??= api<Providers>('/auth/providers').catch(() => { providersCache = null; return { google: null } })
  return providersCache
}

/** A social sign-in from someone DearIvy doesn't know yet: they choose a username and give their birthday to finish. */
export interface SocialPending {
  ticket: string
  profile: { provider: Provider; name: string; email: string | null; emailVerified: boolean; picture: string | null }
}

/** Signs in with a checked Google token: logs in, or returns what's needed to finish signing up. */
export async function socialSignIn(c: SocialCredential, remember: boolean): Promise<User | SocialPending> {
  const r = await api<{ token: string; user: Profile } | SocialPending>('/auth/social', 'POST', { ...c, remember })
  if ('ticket' in r) return r
  startSession(r.token, r.user, remember)
  return withLinks(r.user)
}

export interface SocialFinish { ticket: string; name: string; username: string; email: string; birthday: string; photo: string | null; guardianConsent: boolean }

export async function finishSocialSignUp(f: SocialFinish, code?: Code): Promise<User | CodeSent> {
  const bad = nameProblem(f.name) ?? usernameProblem(f.username) ?? (emailOk(f.email) ? null : 'Please enter a valid email address.') ?? birthdayProblem(f.birthday)
  if (bad) throw new Error(bad)
  if (ageFrom(f.birthday) < 18 && !f.guardianConsent) throw new Error(CONSENT_NEEDED)
  const r = await api<{ token: string; user: Profile } | CodeSent>('/auth/social/finish', 'POST', {
    ...f, name: f.name.trim(), username: normUsername(f.username), email: normEmail(f.email), remember: true, ...code,
  })
  if ('codeSent' in r) return r
  startSession(r.token, r.user, true)
  return withLinks(r.user)
}

/** Connects a Google account to the signed-in student, so it can be used to log in. */
export async function connectLogin(c: SocialCredential): Promise<User> {
  const { user } = await api<{ user: Profile }>('/me/logins', 'POST', c)
  cacheMe(user)
  return withLinks(user)
}

export async function disconnectLogin(provider: Provider): Promise<User> {
  const { user } = await api<{ user: Profile }>(`/me/logins/${provider}`, 'DELETE')
  cacheMe(user)
  return withLinks(user)
}

/** Everything DearIvy holds about the student, as a JSON download. */
export function exportData(u: User, extra: Record<string, unknown>) {
  const { spotify, google, ...profile } = u
  const data = {
    exported: new Date().toISOString(), profile,
    spotify: spotify && { id: spotify.id, name: spotify.name, connectedAt: spotify.connectedAt },
    googleClassroom: google ? { email: google.email, name: google.name, connectedAt: google.connectedAt } : null,
    ...extra,
  }
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
  const a = Object.assign(document.createElement('a'), { href: url, download: 'dearivy-my-data.json' })
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
