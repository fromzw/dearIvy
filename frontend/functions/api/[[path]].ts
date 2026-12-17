// DearIvy's account server: a Cloudflare Pages Function in front of a D1 (SQLite) database.
// Every request to /api/* lands here. Routes:
//   POST   /api/auth/signup      create an account and a session
//   POST   /api/auth/login       log in with username or email
//   POST   /api/auth/logout      end this session
//   GET    /api/me               the signed-in student
//   PATCH  /api/me               change name, username, birthday, photo or guardian consent
//   POST   /api/me/password      change the password (ends the student's other sessions)
//   DELETE /api/me               delete the account and everything stored with it
//   GET    /api/auth/providers   is Google sign-in on, and are email codes on
//   POST   /api/auth/social      sign in with Google
//   POST   /api/auth/social/finish  make the account for a new social sign-in (username, birthday …)
//   POST   /api/auth/verify-google  check a google account before using it to verify a sign-up email
//   POST   /api/me/logins        connect Google to the signed-in account
//   DELETE /api/me/logins/:name  disconnect one
//   GET|PUT|DELETE /api/me/notes…, GET|PUT /api/me/learner  the student's notes and learner model (functions/lib/notes.ts)
//   POST   /api/auth/reset       forgot password: email a code ({ email }), or set a new password ({ email, code, next })
//   POST   /api/me/password/check  check the password before a reset of learning progress
//   POST   /api/me/explain       explain a highlighted term from the student's own slides (functions/lib/cards.ts)
//   POST   /api/me/cards         draft and check study cards for one part of a note (functions/lib/cards.ts)
//   POST   /api/me/grade         mark a typed answer to a study card (functions/lib/grade.ts)
//   POST   /api/me/presence      this device opened DearIvy ({ device }); GET ?device=&since= asks if another one did (functions/lib/presence.ts)
//
// Passwords never reach the server as typed. The app stretches each one with PBKDF2-SHA256
// (210,000 rounds) into a "password key" first; the server salts and hashes that key again
// before storing it. The slow part runs on the student's device because Workers on the free
// plan only get a few milliseconds of CPU per request.
//
// Social sign-in: the provider's token is checked with the provider (functions/lib/social.ts).
// A known Google account logs straight in. Otherwise, if the provider vouches for
// the email and a DearIvy account has that email, the two are joined. Otherwise the student finishes
// signing up (username, birthday, guardian consent) with a short-lived ticket. Accounts made this
// way have no password until the student sets one under Account.
//
// You can also verify your email at sign-up by logging into Google instead of typing a code.
// We check google says the email is verified, then link that google account to the new account
// so "Continue with Google" works afterwards.

import {
  ageFrom, birthdayProblem, CONSENT_NEEDED, emailOk, nameProblem, normEmail, normUsername, photoOk, usernameProblem,
} from '../../src/data/accountRules'
import { GOOGLE_WEB_CLIENT_ID, PROVIDER_NAME, PROVIDERS, type Provider, type ProviderIds } from '../../src/data/providers'
import { SocialError, verifyGoogle, type SocialProfile } from '../lib/social'
import { checkCode, CODE_TABLE, CodeError, codesOn, forgetCode, sendCode, type MailEnv } from '../lib/emailCode'
import { deleteAllNotes, NOTE_TABLES, NoteError, notesRoute } from '../lib/notes'
import { CARD_TABLE, CardError, draftCards, explainTerm, type CardEnv } from '../lib/cards'
import { RELAY_TABLES, relayRoute } from '../lib/relay'
import { GRADE_TABLE, GradeError, gradeAnswer } from '../lib/grade'
import { PRESENCE_TABLE, presenceRoute } from '../lib/presence'

// The parts of the D1 binding this file uses.
interface D1Stmt {
  bind(...values: unknown[]): D1Stmt
  first<T>(): Promise<T | null>
  all<T>(): Promise<{ results: T[] }>
  run(): Promise<unknown>
}
interface D1Database {
  prepare(sql: string): D1Stmt
  batch(stmts: D1Stmt[]): Promise<unknown[]>
  exec(sql: string): Promise<unknown>
}
interface Env extends MailEnv, CardEnv {
  DB?: D1Database
  GOOGLE_CLIENT_ID?: string // defaults to DearIvy's own client
}
interface Context { request: Request; env: Env; params: { path?: string | string[] }; waitUntil?: (p: Promise<unknown>) => void }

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
  'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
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

// Accounts made with Google have an empty salt and hash until a password is set.
const hasPassword = (r: Row) => r.hash !== ''

async function publicUser(db: D1Database, r: Row) {
  const logins = await db.prepare('SELECT provider FROM identities WHERE user_id = ? ORDER BY created').bind(r.id).all<{ provider: Provider }>()
  return {
    id: r.id, name: r.name, username: r.username, email: r.email, birthday: r.birthday, photo: r.photo,
    joined: r.joined, guardianConsent: Boolean(r.guardian_consent),
    hasPassword: hasPassword(r), logins: logins.results.map((x) => x.provider),
  }
}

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
  `CREATE TABLE IF NOT EXISTS identities (   -- Google accounts joined to a student
     provider TEXT NOT NULL,            -- google
     subject TEXT NOT NULL,             -- the provider's id for the person
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     email TEXT,
     created TEXT NOT NULL,
     PRIMARY KEY (provider, subject),
     UNIQUE (user_id, provider)
   )`,
  `CREATE TABLE IF NOT EXISTS social_pending (  -- social sign-ins waiting for the student to finish signing up
     ticket_hash TEXT PRIMARY KEY,
     provider TEXT NOT NULL,
     subject TEXT NOT NULL,
     email TEXT,
     email_verified INTEGER NOT NULL,
     expires INTEGER NOT NULL
   )`,
  CODE_TABLE,
  ...NOTE_TABLES,
  CARD_TABLE,
  ...RELAY_TABLES,
  GRADE_TABLE,
  PRESENCE_TABLE,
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

const VERIFY_NEEDED = 'Please verify your email with Google to create an account. Press Verify email with Google under the email.'

// All new accounts need a verified email (stops people making lots of accounts with fake emails).
// No code in the request -> send one and tell the app to ask for it. Code in the request -> check it.
// If Resend isn't set up we can't send codes, so google is the only option.
async function needEmailCode(env: Env, db: D1Database, email: string, name: string, b: Record<string, unknown>): Promise<Response | null> {
  if (!codesOn(env)) throw new HttpError(403, VERIFY_NEEDED, 'verify_needed')
  if (typeof b.code !== 'string' || !b.code.trim() || b.resend === true) {
    const wait = await sendCode(env, db, email, name)
    return json({ codeSent: true, email, wait }, 202)
  }
  await checkCode(db, email, b.code)
  return null
}

async function signup(db: D1Database, env: Env, b: Record<string, unknown>) {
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
  // verified through google? then skip the email code
  const google = b.verify && typeof b.verify === 'object' ? await googleForEmail(db, env, b.verify as Record<string, unknown>, email) : null
  if (!google) {
    const ask = await needEmailCode(env, db, email, name, b)
    if (ask) return ask
  }
  const salt = randomHex(16)
  const row: Row = { id, name, username, email, birthday, photo: photo as string | null, guardian_consent: consent ? 1 : 0, joined, salt, hash: await hashKey(key, salt) }
  try {
    await db.batch([
      db.prepare('INSERT INTO users (id, name, username, email, birthday, photo, guardian_consent, joined, salt, hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(row.id, row.name, row.username, row.email, row.birthday, row.photo, row.guardian_consent, row.joined, row.salt, row.hash),
      ...(google ? [db.prepare('INSERT INTO identities (provider, subject, user_id, email, created) VALUES (?, ?, ?, ?, ?)')
        .bind(google.provider, google.subject, row.id, google.email, row.joined)] : []),
    ])
  } catch (e) {
    // Two sign-ups racing for the same email or username: report it like the checks above.
    if (/UNIQUE/i.test(String(e))) {
      await checkTaken(db, { email, username })
      if (google && await findIdentity(db, google)) throw new HttpError(409, GOOGLE_HAS_ACCOUNT, 'provider_has_account')
      throw new HttpError(409, 'That email or username was just taken. Try another.')
    }
    throw e
  }
  await forgetCode(db, email)
  return json({ user: await publicUser(db, row), ...(await newSession(db, id, b.remember !== false)) }, 201)
}

async function login(db: D1Database, b: Record<string, unknown>) {
  const raw = String(b.login ?? '')
  const ident = raw.includes('@') && !raw.trim().startsWith('@') ? normEmail(raw) : normUsername(raw)
  const key = passwordKey(b.key)
  if (!ident) throw new HttpError(400, 'Please enter your username or email, and your password.')
  if (await tooManyFails(db, ident)) throw new HttpError(429, 'Too many tries. Please wait 15 minutes and try again.')
  const user = await db.prepare(ident.includes('@') ? 'SELECT * FROM users WHERE email = ?' : 'SELECT * FROM users WHERE username = ?').bind(ident).first<Row>()
  // Hash even when nobody has that name, so both failures take the same time and read the same.
  const h = await hashKey(key, user?.salt || '00'.repeat(16))
  if (!user || !same(h, user.hash)) {
    await noteFail(db, ident)
    if (user && !hasPassword(user)) {
      const via = (await publicUser(db, user)).logins.map((p) => PROVIDER_NAME[p]).join(' or ') || 'Google'
      throw new HttpError(401, `This account signs in with ${via}. Use Continue with ${via} below, or set a password under Account once you’re in.`, 'no_password')
    }
    throw new HttpError(401, 'That username or email and password don’t match an account.', 'no_match')
  }
  await db.prepare('DELETE FROM login_fails WHERE key = ?').bind(ident).run()
  return json({ user: await publicUser(db, user), ...(await newSession(db, user.id, b.remember !== false)) })
}

/**
 * Forgot password. With only an email, a code is sent if an account has that email (the answer is the same
 * either way, so it can't be used to find out who has an account). With the code and a new password key,
 * the password is replaced, every other session ends and the student is logged in.
 */
async function resetPassword(db: D1Database, env: Env, b: Record<string, unknown>) {
  if (!codesOn(env)) throw new HttpError(503, 'Resetting a password by email isn’t set up on this site yet.', 'no_email')
  const email = normEmail(String(b.email ?? ''))
  if (!emailOk(email)) throw new HttpError(400, 'Please enter the email you signed up with.')
  if (await tooManyFails(db, `reset:${email}`)) throw new HttpError(429, 'Too many tries. Please wait 15 minutes and try again.')
  const user = await db.prepare('SELECT * FROM users WHERE email = ?').bind(email).first<Row>()
  if (typeof b.code !== 'string' || !b.code.trim()) {
    const wait = user ? await sendCode(env, db, email, user.name, 'reset') : 60
    return json({ codeSent: true, email, wait })
  }
  const key = passwordKey(b.next)
  if (!user) { await noteFail(db, `reset:${email}`); throw new HttpError(400, 'That code isn’t right. Check the email and try again.', 'bad_code') }
  await checkCode(db, email, b.code)
  const salt = randomHex(16)
  await db.batch([
    db.prepare('UPDATE users SET salt = ?, hash = ? WHERE id = ?').bind(salt, await hashKey(key, salt), user.id),
    db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(user.id),
    db.prepare('DELETE FROM login_fails WHERE key = ? OR key = ? OR key = ?').bind(email, user.username, `reset:${email}`),
  ])
  await forgetCode(db, email)
  return json({ user: await publicUser(db, { ...user, hash: 'set' }), ...(await newSession(db, user.id, b.remember !== false)) })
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
  return json({ user: await publicUser(db, next) })
}

async function checkPassword(me: Row, key: unknown) {
  if (!hasPassword(me)) throw new HttpError(403, 'This account has no password yet.', 'no_password')
  if (!same(await hashKey(passwordKey(key), me.salt), me.hash)) throw new HttpError(403, 'That password isn’t right.', 'wrong_password')
}

// ---- Google ----

const providerIds = (env: Env): ProviderIds => ({
  google: env.GOOGLE_CLIENT_ID?.trim() || GOOGLE_WEB_CLIENT_ID,
})
const PENDING_FOR = 30 * 60_000

async function verifySocial(env: Env, b: Record<string, unknown>): Promise<SocialProfile> {
  const provider = b.provider as Provider
  if (!PROVIDERS.includes(provider)) throw new HttpError(400, 'That sign-in option isn’t available.')
  const id = providerIds(env)[provider]
  if (!id) throw new HttpError(400, `${PROVIDER_NAME[provider]} sign-in isn’t switched on yet.`, 'provider_off')
  const token = b.token
  if (typeof token !== 'string' || !token || token.length > 8192) throw new HttpError(400, `${PROVIDER_NAME[provider]} sign-in didn’t go through. Please try again.`)
  try {
    return await verifyGoogle(token, id)
  } catch (e) {
    if (e instanceof SocialError) throw new HttpError(401, e.message, 'social_failed')
    throw e
  }
}

const findIdentity = (db: D1Database, p: SocialProfile) =>
  db.prepare('SELECT users.* FROM identities JOIN users ON users.id = identities.user_id WHERE identities.provider = ? AND identities.subject = ?').bind(p.provider, p.subject).first<Row>()

async function addIdentity(db: D1Database, userId: string, p: SocialProfile) {
  try {
    await db.prepare('INSERT INTO identities (provider, subject, user_id, email, created) VALUES (?, ?, ?, ?, ?)')
      .bind(p.provider, p.subject, userId, p.email, new Date().toISOString()).run()
  } catch (e) {
    if (/UNIQUE/i.test(String(e))) throw new HttpError(409, `This DearIvy account is already connected to a different ${PROVIDER_NAME[p.provider]} account. Disconnect that one under Account first.`, 'provider_taken')
    throw e
  }
}

const GOOGLE_HAS_ACCOUNT = 'That Google account already has a DearIvy account. Use Continue with Google to log in.'

// google account used to verify a sign-up email. email must be verified by google, match the
// sign-up email, and the google account can't already belong to someone else
async function googleForEmail(db: D1Database, env: Env, b: Record<string, unknown>, email?: string): Promise<SocialProfile> {
  const p = await verifySocial(env, b)
  if (!p.email || !p.emailVerified) throw new HttpError(400, 'Google hasn’t confirmed the email on that account, so it can’t verify it. Use an emailed code instead.', 'email_unverified')
  if (email && p.email !== email) throw new HttpError(400, `That Google account is ${p.email}, not ${email}. Choose the Google account for ${email}, or change the email.`, 'email_mismatch')
  if (await findIdentity(db, p)) throw new HttpError(409, GOOGLE_HAS_ACCOUNT, 'provider_has_account')
  return p
}

// called before sign-up so the form can show the email as verified (doesn't save anything)
async function verifyGoogleEmail(db: D1Database, env: Env, b: Record<string, unknown>) {
  const p = await googleForEmail(db, env, b)
  await checkTaken(db, { email: p.email! })
  return json({ provider: p.provider, email: p.email, name: p.name, picture: p.picture })
}

async function socialLogin(db: D1Database, env: Env, b: Record<string, unknown>) {
  const p = await verifySocial(env, b)
  const remember = b.remember !== false
  const known = await findIdentity(db, p)
  if (known) return json({ user: await publicUser(db, known), ...(await newSession(db, known.id, remember)) })

  const byEmail = p.email ? await db.prepare('SELECT * FROM users WHERE email = ?').bind(p.email).first<Row>() : null
  if (byEmail && p.emailVerified) {
    // The provider vouches that this person owns the email, so this is the same student.
    await addIdentity(db, byEmail.id, p)
    return json({ user: await publicUser(db, byEmail), ...(await newSession(db, byEmail.id, remember)) })
  }
  if (byEmail) {
    throw new HttpError(409, `There’s already a DearIvy account with ${p.email}. Log in with your password, then connect ${PROVIDER_NAME[p.provider]} under Account.`, 'email_taken')
  }

  // Someone new: they finish signing up with this ticket, so the provider's token isn't needed again.
  const ticket = randomHex(32)
  await db.batch([
    db.prepare('DELETE FROM social_pending WHERE expires < ?').bind(Date.now()),
    db.prepare('INSERT INTO social_pending (ticket_hash, provider, subject, email, email_verified, expires) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(await sha256(ticket), p.provider, p.subject, p.email, p.emailVerified ? 1 : 0, Date.now() + PENDING_FOR),
  ])
  return json({ ticket, profile: { provider: p.provider, name: p.name, email: p.email, emailVerified: p.emailVerified, picture: p.picture } })
}

async function socialFinish(db: D1Database, env: Env, b: Record<string, unknown>) {
  const ticketHash = typeof b.ticket === 'string' && /^[0-9a-f]{64}$/.test(b.ticket) ? await sha256(b.ticket) : ''
  const pending = ticketHash ? await db.prepare('SELECT * FROM social_pending WHERE ticket_hash = ? AND expires > ?').bind(ticketHash, Date.now())
    .first<{ provider: Provider; subject: string; email: string | null; email_verified: number }>() : null
  if (!pending) throw new HttpError(410, 'That sign-in took too long. Please start again.', 'ticket_expired')

  const name = String(b.name ?? '').trim()
  const username = normUsername(String(b.username ?? ''))
  // An email the provider vouched for is used as it is; otherwise the student types one.
  const email = pending.email_verified && pending.email ? pending.email : normEmail(String(b.email ?? ''))
  const birthday = String(b.birthday ?? '')
  const photo = b.photo ?? null
  const consent = b.guardianConsent === true
  const bad = nameProblem(name) ?? usernameProblem(username) ?? (emailOk(email) ? null : 'Please enter a valid email address.') ?? birthdayProblem(birthday)
    ?? (photoOk(photo) ? null : 'That photo could not be saved. Try another picture.')
    ?? (ageFrom(birthday) < 18 && !consent ? CONSENT_NEEDED : null)
  if (bad) throw new HttpError(400, bad)
  await checkTaken(db, { email, username })
  // An email Google didn't vouch for is checked with a code, like any other sign-up.
  if (!(pending.email_verified && pending.email)) {
    const ask = await needEmailCode(env, db, email, name, b)
    if (ask) return ask
  }

  const row: Row = { id: crypto.randomUUID(), name, username, email, birthday, photo: photo as string | null, guardian_consent: consent ? 1 : 0, joined: new Date().toISOString(), salt: '', hash: '' }
  try {
    await db.batch([
      db.prepare('INSERT INTO users (id, name, username, email, birthday, photo, guardian_consent, joined, salt, hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(row.id, row.name, row.username, row.email, row.birthday, row.photo, row.guardian_consent, row.joined, row.salt, row.hash),
      db.prepare('INSERT INTO identities (provider, subject, user_id, email, created) VALUES (?, ?, ?, ?, ?)')
        .bind(pending.provider, pending.subject, row.id, pending.email, row.joined),
      db.prepare('DELETE FROM social_pending WHERE ticket_hash = ?').bind(ticketHash),
    ])
  } catch (e) {
    if (/UNIQUE/i.test(String(e))) {
      await checkTaken(db, { email, username })
      throw new HttpError(409, `That ${PROVIDER_NAME[pending.provider]} account already has a DearIvy account. Sign in with it again.`)
    }
    throw e
  }
  await forgetCode(db, email)
  return json({ user: await publicUser(db, row), ...(await newSession(db, row.id, b.remember !== false)) }, 201)
}

async function route(db: D1Database, env: Env, req: Request, path: string): Promise<Response> {
  const m = req.method
  if (path === 'auth/signup' && m === 'POST') return signup(db, env, await body(req))
  if (path === 'auth/login' && m === 'POST') return login(db, await body(req))
  if (path === 'auth/providers' && m === 'GET') return json({ ...providerIds(env), emailCodes: codesOn(env) })
  if (path === 'auth/reset' && m === 'POST') return resetPassword(db, env, await body(req))
  if (path === 'auth/social' && m === 'POST') return socialLogin(db, env, await body(req))
  if (path === 'auth/social/finish' && m === 'POST') return socialFinish(db, env, await body(req))
  if (path === 'auth/verify-google' && m === 'POST') return verifyGoogleEmail(db, env, await body(req))
  if (path === 'auth/logout' && m === 'POST') {
    const token = /^Bearer ([0-9a-f]{64})$/.exec(req.headers.get('Authorization') ?? '')?.[1]
    if (token) await db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256(token)).run()
    return json({ ok: true })
  }
  if (path === 'me' || path.startsWith('me/')) {
    const { user: me, tokenHash } = await signedIn(db, req)
    if (path === 'me' && m === 'GET') return json({ user: await publicUser(db, me) })
    if (path === 'me' && m === 'PATCH') return updateMe(db, me, await body(req))
    if (path === 'me' && m === 'DELETE') {
      const b = await body(req)
      // Accounts without a password confirm by typing DELETE instead.
      if (hasPassword(me)) await checkPassword(me, b.key)
      else if (b.confirm !== 'DELETE') throw new HttpError(400, 'Type DELETE to confirm.')
      await db.batch([
        ...deleteAllNotes(db, me.id),
        db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(me.id),
        db.prepare('DELETE FROM card_use WHERE user_id = ?').bind(me.id),
        db.prepare('DELETE FROM grade_use WHERE user_id = ?').bind(me.id),
        db.prepare('DELETE FROM presence WHERE user_id = ?').bind(me.id),
        db.prepare('DELETE FROM identities WHERE user_id = ?').bind(me.id),
        db.prepare('DELETE FROM users WHERE id = ?').bind(me.id),
      ])
      return json({ ok: true })
    }
    if (path === 'me/password' && m === 'POST') {
      const b = await body(req)
      // A first password (for an account made with Google) needs no current one.
      if (hasPassword(me)) await checkPassword(me, b.key)
      const salt = randomHex(16)
      await db.batch([
        db.prepare('UPDATE users SET salt = ?, hash = ? WHERE id = ?').bind(salt, await hashKey(passwordKey(b.next), salt), me.id),
        db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').bind(me.id, tokenHash),
      ])
      return json({ ok: true, user: await publicUser(db, { ...me, hash: 'set' }) })
    }
    if (path === 'me/logins' && m === 'POST') {
      const p = await verifySocial(env, await body(req))
      const owner = await findIdentity(db, p)
      if (owner && owner.id !== me.id) throw new HttpError(409, `That ${PROVIDER_NAME[p.provider]} account is already used to sign in to another DearIvy account.`, 'provider_in_use')
      if (!owner) await addIdentity(db, me.id, p)
      return json({ user: await publicUser(db, me) })
    }
    if (path === 'me/notes' || path.startsWith('me/notes/') || path === 'me/learner') {
      const r = await notesRoute(db, me.id, req, path, CORS)
      if (r) return r
    }
    if (path === 'me/password/check' && m === 'POST') {
      if (await tooManyFails(db, `check:${me.id}`)) throw new HttpError(429, 'Too many tries. Please wait 15 minutes and try again.')
      try { await checkPassword(me, (await body(req)).key) } catch (e) { if ((e as HttpError).code === 'wrong_password') await noteFail(db, `check:${me.id}`); throw e }
      return json({ ok: true })
    }
    if (path === 'me/explain' && m === 'POST') return json(await explainTerm(env, db, me.id, await body(req)))
    if (path === 'me/cards' && m === 'POST') return json(await draftCards(env, db, me.id, await body(req)))
    if (path === 'me/grade' && m === 'POST') return json(await gradeAnswer(env, db, me.id, await body(req)))
    if (path === 'me/presence') {
      const r = await presenceRoute(db, me.id, req, m === 'POST' ? await body(req) : {})
      if (r) return json(r)
    }
    const unlink = /^me\/logins\/(google)$/.exec(path)
    if (unlink && m === 'DELETE') {
      const { logins } = await publicUser(db, me)
      if (!hasPassword(me) && logins.length <= 1) throw new HttpError(400, 'Set a password first, so you can still log in after disconnecting this.', 'last_login')
      await db.prepare('DELETE FROM identities WHERE user_id = ? AND provider = ?').bind(me.id, unlink[1]).run()
      return json({ user: await publicUser(db, me) })
    }
  }
  if (path === 'health' && m === 'GET') return json({ ok: true })
  throw new HttpError(404, 'Not found.')
}

export async function onRequest(ctx: Context): Promise<Response> {
  const { request, env, params } = ctx
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })
  const path = (Array.isArray(params.path) ? params.path : [params.path ?? '']).join('/')
  try {
    if (!env.DB) throw new HttpError(503, 'DearIvy’s account server isn’t set up yet. Please try again later.', 'no_database')
    await ensureSchema(env.DB)
    const relayed = await relayRoute(env.DB, request, path, CORS, (p) => ctx.waitUntil?.(p))
    if (relayed) return relayed
    return await route(env.DB, env, request, path)
  } catch (e) {
    if (e instanceof HttpError || e instanceof CodeError || e instanceof NoteError || e instanceof CardError || e instanceof GradeError) return json({ error: e.message, code: e.code }, e.status)
    console.error(e)
    return json({ error: 'Something went wrong on DearIvy’s side. Please try again.' }, 500)
  }
}
