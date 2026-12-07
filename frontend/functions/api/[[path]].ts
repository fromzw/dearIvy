// DearIvy's account server: a Cloudflare Pages Function in front of a D1 (SQLite) database.
// Every request to /api/* lands here. Routes:
//   POST   /api/auth/signup      create an account and a session
//   POST   /api/auth/login       log in with username or email
//   POST   /api/auth/logout      end this session
//   GET    /api/me               the signed-in student
//   PATCH  /api/me               change name, username, birthday, photo or guardian consent
//   POST   /api/me/password      change the password (ends the student's other sessions)
//   DELETE /api/me               delete the account and everything stored with it
//
// Passwords never reach the server as typed. The app stretches each one with PBKDF2-SHA256
// (210,000 rounds) into a "password key" first; the server salts and hashes that key again
// before storing it. The slow part runs on the student's device because Workers on the free
// plan only get a few milliseconds of CPU per request.

import {
  ageFrom, birthdayProblem, CONSENT_NEEDED, emailOk, nameProblem, normEmail, normUsername, photoOk, usernameProblem,
} from '../../src/data/accountRules'

// The parts of the D1 binding this file uses.
interface D1Stmt {
  bind(...values: unknown[]): D1Stmt
  first<T>(): Promise<T | null>
  run(): Promise<unknown>
}
interface D1Database {
  prepare(sql: string): D1Stmt
  batch(stmts: D1Stmt[]): Promise<unknown[]>
  exec(sql: string): Promise<unknown>
}
interface Env { DB?: D1Database }
interface Context { request: Request; env: Env; params: { path?: string | string[] } }

interface Row {
  id: string; name: string; username: string; email: string; birthday: string; photo: string | null
  guardian_consent: number; joined: string; salt: string; hash: string
}

const DAY = 86_400_000
const SERVER_ROUNDS = 1_000
const MAX_BODY = 300_000
const MAX_FAILS = 10 // failed log-ins per username or email in a window
const FAIL_WINDOW = 15 * 60_000

class HttpError extends Error {
  constructor(public status: number, message: string, public code?: string) { super(message) }
}

const CORS = {
  // The desktop app calls the site from its own origin. Sessions travel in the Authorization header,
  // not cookies, so allowing any origin does not let other sites act for a student.
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Max-Age': '86400',
}
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...CORS } })

const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('')
const unhex = (s: string) => new Uint8Array((s.match(/../g) ?? []).map((h) => parseInt(h, 16)))
const randomHex = (bytes: number) => hex(crypto.getRandomValues(new Uint8Array(bytes)))
const sha256 = async (s: string) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))
const same = (a: string, b: string) => a.length === b.length && [...a].reduce((d, c, i) => d | (c.charCodeAt(0) ^ b.charCodeAt(i)), 0) === 0

async function hashKey(key: string, salt: string): Promise<string> {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(key), 'PBKDF2', false, ['deriveBits'])
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: unhex(salt), iterations: SERVER_ROUNDS }, k, 256))
}

/** A password key is the 64-character hex string the app derives from the password. */
function passwordKey(v: unknown): string {
  if (typeof v !== 'string' || !/^[0-9a-f]{64}$/.test(v)) throw new HttpError(400, 'Please enter your password.')
  return v
}

const publicUser = (r: Row) => ({
  id: r.id, name: r.name, username: r.username, email: r.email, birthday: r.birthday, photo: r.photo,
  joined: r.joined, guardianConsent: Boolean(r.guardian_consent),
})

// The database: students, their log-in sessions and recent failed log-ins (to slow down guessing).
const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
     id TEXT PRIMARY KEY,
     name TEXT NOT NULL,
     username TEXT NOT NULL UNIQUE,
     email TEXT NOT NULL UNIQUE,
     birthday TEXT NOT NULL,            -- YYYY-MM-DD
     photo TEXT,                        -- small square JPEG as a data URL
     guardian_consent INTEGER NOT NULL DEFAULT 0,
     joined TEXT NOT NULL,              -- ISO date
     salt TEXT NOT NULL,
     hash TEXT NOT NULL                 -- PBKDF2-SHA256 of the password key
   )`,
  `CREATE TABLE IF NOT EXISTS sessions (
     token_hash TEXT PRIMARY KEY,       -- SHA-256 of the token; the token itself is only on the device
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     created TEXT NOT NULL,
     expires INTEGER NOT NULL           -- ms since epoch
   )`,
  'CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id)',
  'CREATE TABLE IF NOT EXISTS login_fails (key TEXT PRIMARY KEY, count INTEGER NOT NULL, window_start INTEGER NOT NULL)',
]

// Tables are created on first use, so a new database needs no setup step.
let ready: Promise<unknown> | null = null
const ensureSchema = (db: D1Database) => (ready ??= db.batch(SCHEMA.map((s) => db.prepare(s))).catch((e) => { ready = null; throw e }))

async function body(req: Request): Promise<Record<string, unknown>> {
  const text = await req.text()
  if (text.length > MAX_BODY) throw new HttpError(413, 'That is too much to save at once. Try a smaller photo.')
  try {
    const v = JSON.parse(text || '{}')
    if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>
  } catch { /* falls through */ }
  throw new HttpError(400, 'That request could not be read.')
}

async function newSession(db: D1Database, userId: string, remember: boolean) {
  const token = randomHex(32)
  const expires = Date.now() + (remember ? 30 * DAY : DAY)
  await db.batch([
    db.prepare('DELETE FROM sessions WHERE user_id = ? AND expires < ?').bind(userId, Date.now()),
    db.prepare('INSERT INTO sessions (token_hash, user_id, created, expires) VALUES (?, ?, ?, ?)').bind(await sha256(token), userId, new Date().toISOString(), expires),
  ])
  return { token, expires }
}

async function signedIn(db: D1Database, req: Request): Promise<{ user: Row; tokenHash: string }> {
  const token = /^Bearer ([0-9a-f]{64})$/.exec(req.headers.get('Authorization') ?? '')?.[1]
  if (!token) throw new HttpError(401, 'Please log in again.', 'signed_out')
  const tokenHash = await sha256(token)
  const user = await db.prepare('SELECT users.* FROM sessions JOIN users ON users.id = sessions.user_id WHERE sessions.token_hash = ? AND sessions.expires > ?')
    .bind(tokenHash, Date.now()).first<Row>()
  if (!user) throw new HttpError(401, 'Your session has ended. Please log in again.', 'signed_out')
  return { user, tokenHash }
}

async function checkTaken(db: D1Database, { email, username }: { email?: string; username?: string }, exceptId = '') {
  if (email && await db.prepare('SELECT 1 FROM users WHERE email = ? AND id != ?').bind(email, exceptId).first())
    throw new HttpError(409, 'There is already an account with that email. Log in instead.', 'email_taken')
  if (username && await db.prepare('SELECT 1 FROM users WHERE username = ? AND id != ?').bind(username, exceptId).first())
    throw new HttpError(409, 'That username is taken. Try another.', 'username_taken')
}

async function tooManyFails(db: D1Database, key: string) {
  const r = await db.prepare('SELECT count, window_start FROM login_fails WHERE key = ?').bind(key).first<{ count: number; window_start: number }>()
  return Boolean(r && Date.now() - r.window_start < FAIL_WINDOW && r.count >= MAX_FAILS)
}
const noteFail = (db: D1Database, key: string) => db.prepare(
  `INSERT INTO login_fails (key, count, window_start) VALUES (?1, 1, ?2)
   ON CONFLICT(key) DO UPDATE SET count = CASE WHEN ?2 - window_start > ?3 THEN 1 ELSE count + 1 END,
                                  window_start = CASE WHEN ?2 - window_start > ?3 THEN ?2 ELSE window_start END`,
).bind(key, Date.now(), FAIL_WINDOW).run()

async function signup(db: D1Database, b: Record<string, unknown>) {
  const name = String(b.name ?? '').trim()
  const username = normUsername(String(b.username ?? ''))
  const email = normEmail(String(b.email ?? ''))
  const birthday = String(b.birthday ?? '')
  const photo = b.photo ?? null
  const consent = b.guardianConsent === true
  const bad = nameProblem(name) ?? usernameProblem(username) ?? (emailOk(email) ? null : 'Please enter a valid email address.') ?? birthdayProblem(birthday)
    ?? (photoOk(photo) ? null : 'That photo could not be saved. Try another picture.')
    ?? (ageFrom(birthday) < 18 && !consent ? CONSENT_NEEDED : null)
  if (bad) throw new HttpError(400, bad)
  const key = passwordKey(b.key)

  // An account made in this browser before the server existed keeps its id, so the notes,
  // cards and settings saved under that id on the device stay attached to it.
  let id: string = crypto.randomUUID()
  let joined = new Date().toISOString()
  const legacy = b.legacy as { id?: unknown; joined?: unknown } | undefined
  if (legacy && typeof legacy === 'object') {
    if (typeof legacy.id === 'string' && /^[0-9a-f-]{36}$/.test(legacy.id)) {
      if (await db.prepare('SELECT 1 FROM users WHERE id = ?').bind(legacy.id).first()) throw new HttpError(409, 'This account has already been moved online. Log in with its email instead.', 'already_moved')
      id = legacy.id
    }
    if (typeof legacy.joined === 'string' && !Number.isNaN(Date.parse(legacy.joined)) && Date.parse(legacy.joined) <= Date.now()) joined = new Date(legacy.joined).toISOString()
  }

  await checkTaken(db, { email, username })
  const salt = randomHex(16)
  const row: Row = { id, name, username, email, birthday, photo: photo as string | null, guardian_consent: consent ? 1 : 0, joined, salt, hash: await hashKey(key, salt) }
  try {
    await db.prepare('INSERT INTO users (id, name, username, email, birthday, photo, guardian_consent, joined, salt, hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(row.id, row.name, row.username, row.email, row.birthday, row.photo, row.guardian_consent, row.joined, row.salt, row.hash).run()
  } catch (e) {
    // Two sign-ups racing for the same email or username: report it like the checks above.
    if (/UNIQUE/i.test(String(e))) { await checkTaken(db, { email, username }); throw new HttpError(409, 'That email or username was just taken. Try another.') }
    throw e
  }
  return json({ user: publicUser(row), ...(await newSession(db, id, b.remember !== false)) }, 201)
}

async function login(db: D1Database, b: Record<string, unknown>) {
  const raw = String(b.login ?? '')
  const ident = raw.includes('@') && !raw.trim().startsWith('@') ? normEmail(raw) : normUsername(raw)
  const key = passwordKey(b.key)
  if (!ident) throw new HttpError(400, 'Please enter your username or email, and your password.')
  if (await tooManyFails(db, ident)) throw new HttpError(429, 'Too many tries. Please wait 15 minutes and try again.')
  const user = await db.prepare(ident.includes('@') ? 'SELECT * FROM users WHERE email = ?' : 'SELECT * FROM users WHERE username = ?').bind(ident).first<Row>()
  // Hash even when nobody has that name, so both failures take the same time and read the same.
  const h = await hashKey(key, user?.salt ?? '00'.repeat(16))
  if (!user || !same(h, user.hash)) {
    await noteFail(db, ident)
    throw new HttpError(401, 'That username or email and password don’t match an account.', 'no_match')
  }
  await db.prepare('DELETE FROM login_fails WHERE key = ?').bind(ident).run()
  return json({ user: publicUser(user), ...(await newSession(db, user.id, b.remember !== false)) })
}

async function updateMe(db: D1Database, me: Row, b: Record<string, unknown>) {
  const next = { ...me }
  if (b.name !== undefined) { const bad = nameProblem(String(b.name)); if (bad) throw new HttpError(400, bad); next.name = String(b.name).trim() }
  if (b.username !== undefined) { const u = normUsername(String(b.username)); const bad = usernameProblem(u); if (bad) throw new HttpError(400, bad); next.username = u }
  if (b.birthday !== undefined) { const bad = birthdayProblem(String(b.birthday)); if (bad) throw new HttpError(400, bad); next.birthday = String(b.birthday) }
  if (b.photo !== undefined) { if (!photoOk(b.photo)) throw new HttpError(400, 'That photo could not be saved. Try another picture.'); next.photo = b.photo as string | null }
  if (b.guardianConsent !== undefined) next.guardian_consent = b.guardianConsent === true ? 1 : 0
  if (ageFrom(next.birthday) < 18 && !next.guardian_consent) throw new HttpError(400, 'Learners under 18 need a parent or guardian’s consent.')
  if (next.username !== me.username) await checkTaken(db, { username: next.username }, me.id)
  try {
    await db.prepare('UPDATE users SET name = ?, username = ?, birthday = ?, photo = ?, guardian_consent = ? WHERE id = ?')
      .bind(next.name, next.username, next.birthday, next.photo, next.guardian_consent, me.id).run()
  } catch (e) {
    if (/UNIQUE/i.test(String(e))) throw new HttpError(409, 'That username is taken. Try another.', 'username_taken')
    throw e
  }
  return json({ user: publicUser(next) })
}

async function checkPassword(me: Row, key: unknown) {
  if (!same(await hashKey(passwordKey(key), me.salt), me.hash)) throw new HttpError(403, 'That password isn’t right.', 'wrong_password')
}

async function route(db: D1Database, req: Request, path: string): Promise<Response> {
  const m = req.method
  if (path === 'auth/signup' && m === 'POST') return signup(db, await body(req))
  if (path === 'auth/login' && m === 'POST') return login(db, await body(req))
  if (path === 'auth/logout' && m === 'POST') {
    const token = /^Bearer ([0-9a-f]{64})$/.exec(req.headers.get('Authorization') ?? '')?.[1]
    if (token) await db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256(token)).run()
    return json({ ok: true })
  }
  if (path === 'me' || path === 'me/password') {
    const { user: me, tokenHash } = await signedIn(db, req)
    if (path === 'me' && m === 'GET') return json({ user: publicUser(me) })
    if (path === 'me' && m === 'PATCH') return updateMe(db, me, await body(req))
    if (path === 'me' && m === 'DELETE') {
      await checkPassword(me, (await body(req)).key)
      await db.batch([db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(me.id), db.prepare('DELETE FROM users WHERE id = ?').bind(me.id)])
      return json({ ok: true })
    }
    if (path === 'me/password' && m === 'POST') {
      const b = await body(req)
      await checkPassword(me, b.key)
      const salt = randomHex(16)
      await db.batch([
        db.prepare('UPDATE users SET salt = ?, hash = ? WHERE id = ?').bind(salt, await hashKey(passwordKey(b.next), salt), me.id),
        db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').bind(me.id, tokenHash),
      ])
      return json({ ok: true })
    }
  }
  if (path === 'health' && m === 'GET') return json({ ok: true })
  throw new HttpError(404, 'Not found.')
}

export async function onRequest({ request, env, params }: Context): Promise<Response> {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })
  const path = (Array.isArray(params.path) ? params.path : [params.path ?? '']).join('/')
  try {
    if (!env.DB) throw new HttpError(503, 'DearIvy’s account server isn’t set up yet. Please try again later.', 'no_database')
    await ensureSchema(env.DB)
    return await route(env.DB, request, path)
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message, code: e.code }, e.status)
    console.error(e)
    return json({ error: 'Something went wrong on DearIvy’s side. Please try again.' }, 500)
  }
}
