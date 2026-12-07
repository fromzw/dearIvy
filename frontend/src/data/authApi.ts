// Student accounts (the USER table in the ERD). Until the FastAPI auth endpoints exist, accounts live
// in this browser: passwords are salted and hashed with PBKDF2-SHA256 and never stored as typed.
// Each function matches one planned endpoint, so swapping in fetch() later leaves the screens alone:
//   signUp → POST /auth/signup   logIn → POST /auth/login   logOut → POST /auth/logout
//   updateUser → PATCH /users/me   changePassword → POST /users/me/password   deleteAccount → DELETE /users/me

export interface SpotifyLink {
  id: string
  name: string
  image: string | null
  accessToken: string
  refreshToken: string
  expiresAt: number // ms since epoch
  connectedAt: string
}

export interface User {
  id: string
  name: string
  email: string
  birthday: string // YYYY-MM-DD
  photo: string | null // a small square JPEG data URL
  joined: string // ISO date
  guardianConsent: boolean
  spotify: SpotifyLink | null
}

interface Stored extends User { salt: string; hash: string }

const ACCOUNTS = 'dearivy.accounts.v1'
const SESSION = 'dearivy.session.v1'
export const MIN_AGE = 13
export const MIN_PASSWORD = 8

const load = (): Stored[] => {
  try { return JSON.parse(localStorage.getItem(ACCOUNTS) ?? '[]') as Stored[] } catch { return [] }
}
const save = (xs: Stored[]) => {
  try { localStorage.setItem(ACCOUNTS, JSON.stringify(xs)) } catch { throw new Error('This browser’s storage is full, so the account could not be saved. Try a smaller photo.') }
}
const strip = ({ salt: _s, hash: _h, ...u }: Stored): User => u
const norm = (email: string) => email.trim().toLowerCase()

const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('')
const unhex = (s: string) => new Uint8Array(s.match(/../g)!.map((h) => parseInt(h, 16)))

async function hashPassword(password: string, salt: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: unhex(salt), iterations: 210_000 }, key, 256)
  return hex(bits)
}

/** Compares two hex strings in constant time. */
const same = (a: string, b: string) => a.length === b.length && [...a].reduce((d, c, i) => d | (c.charCodeAt(0) ^ b.charCodeAt(i)), 0) === 0

/** Whole years between a YYYY-MM-DD birthday and today. */
export function ageFrom(birthday: string, now = new Date()): number {
  const [y, m, d] = birthday.split('-').map(Number)
  let age = now.getFullYear() - y
  if (now.getMonth() + 1 < m || (now.getMonth() + 1 === m && now.getDate() < d)) age--
  return age
}

export function ageGroup(birthday: string): string {
  const a = ageFrom(birthday)
  return a < 18 ? 'Under 18' : a <= 24 ? '18 to 24' : a <= 34 ? '25 to 34' : '35 and over'
}

export const emailOk = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e.trim())

export function birthdayProblem(birthday: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birthday)) return 'Please enter your birthday.'
  const a = ageFrom(birthday)
  if (a > 120 || new Date(birthday) > new Date()) return 'Please check your birthday.'
  if (a < MIN_AGE) return `DearIvy is for learners aged ${MIN_AGE} and over.`
  return null
}

export function passwordProblem(p: string): string | null {
  if (p.length < MIN_PASSWORD) return `Use at least ${MIN_PASSWORD} characters.`
  if (!/[A-Za-z]/.test(p) || !/\d/.test(p)) return 'Mix letters and at least one number.'
  return null
}

function startSession(id: string, remember: boolean) {
  localStorage.removeItem(SESSION)
  sessionStorage.removeItem(SESSION)
  ;(remember ? localStorage : sessionStorage).setItem(SESSION, id)
}

/** The signed-in student, or null. */
export function currentUser(): User | null {
  const id = localStorage.getItem(SESSION) ?? sessionStorage.getItem(SESSION)
  const u = id ? load().find((x) => x.id === id) : undefined
  return u ? strip(u) : null
}

export interface SignUp { name: string; email: string; password: string; birthday: string; photo: string | null; guardianConsent: boolean }

export async function signUp(f: SignUp): Promise<User> {
  const name = f.name.trim()
  if (!name) throw new Error('Please enter your name.')
  if (!emailOk(f.email)) throw new Error('Please enter a valid email address.')
  const bad = birthdayProblem(f.birthday) ?? passwordProblem(f.password)
  if (bad) throw new Error(bad)
  if (ageFrom(f.birthday) < 18 && !f.guardianConsent) throw new Error('A parent or guardian needs to agree before we store study records for learners under 18.')
  const all = load()
  if (all.some((x) => x.email === norm(f.email))) throw new Error('There is already an account with that email. Log in instead.')
  const salt = hex(crypto.getRandomValues(new Uint8Array(16)))
  const u: Stored = {
    id: crypto.randomUUID(), name, email: norm(f.email), birthday: f.birthday, photo: f.photo,
    joined: new Date().toISOString(), guardianConsent: f.guardianConsent, spotify: null,
    salt, hash: await hashPassword(f.password, salt),
  }
  save([...all, u])
  startSession(u.id, true)
  return strip(u)
}

export async function logIn(email: string, password: string, remember: boolean): Promise<User> {
  const u = load().find((x) => x.email === norm(email))
  // Hash even when the email is unknown, so both failures take the same time and read the same.
  const h = await hashPassword(password, u?.salt ?? '00'.repeat(16))
  if (!u || !same(h, u.hash)) throw new Error('That email and password don’t match an account on this device.')
  startSession(u.id, remember)
  return strip(u)
}

export function logOut() {
  localStorage.removeItem(SESSION)
  sessionStorage.removeItem(SESSION)
}

export type ProfilePatch = Partial<Pick<User, 'name' | 'birthday' | 'photo' | 'guardianConsent' | 'spotify'>>

export function updateUser(id: string, patch: ProfilePatch): User {
  const all = load()
  const i = all.findIndex((x) => x.id === id)
  if (i < 0) throw new Error('This account no longer exists. Please log in again.')
  if (patch.name !== undefined && !patch.name.trim()) throw new Error('Please enter your name.')
  if (patch.birthday !== undefined) { const bad = birthdayProblem(patch.birthday); if (bad) throw new Error(bad) }
  const next = { ...all[i], ...patch, ...(patch.name ? { name: patch.name.trim() } : {}) }
  if (ageFrom(next.birthday) < 18 && !next.guardianConsent) throw new Error('Learners under 18 need a parent or guardian’s consent.')
  all[i] = next
  save(all)
  return strip(next)
}

async function checkPassword(id: string, password: string): Promise<Stored[]> {
  const all = load()
  const u = all.find((x) => x.id === id)
  if (!u || !same(await hashPassword(password, u.salt), u.hash)) throw new Error('That password isn’t right.')
  return all
}

export async function changePassword(id: string, current: string, next: string): Promise<void> {
  const all = await checkPassword(id, current)
  const bad = passwordProblem(next)
  if (bad) throw new Error(bad)
  const u = all.find((x) => x.id === id)!
  u.salt = hex(crypto.getRandomValues(new Uint8Array(16)))
  u.hash = await hashPassword(next, u.salt)
  save(all)
}

export async function deleteAccount(id: string, password: string): Promise<void> {
  const all = await checkPassword(id, password)
  save(all.filter((x) => x.id !== id))
  logOut()
}

/** Everything DearIvy holds about the student, as a JSON download. */
export function exportData(u: User, extra: Record<string, unknown>) {
  const { spotify, ...profile } = u
  const data = { exported: new Date().toISOString(), profile, spotify: spotify && { id: spotify.id, name: spotify.name, connectedAt: spotify.connectedAt }, ...extra }
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
  const a = Object.assign(document.createElement('a'), { href: url, download: 'dearivy-my-data.json' })
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
