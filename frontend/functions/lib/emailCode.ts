// Email codes. At sign-up, a 6-digit code is emailed to a new student, who types it in before the account
// is made, so every account's email is known to belong to the person who made it. A student who forgot their
// password gets a code the same way and types it in with a new password.
// Emails are sent with Resend (resend.com). Codes are switched off while RESEND_API_KEY isn't set,
// for example when working locally.
// This file has no request handlers, so Cloudflare Pages does not turn it into a route.

interface Stmt { bind(...v: unknown[]): Stmt; first<T>(): Promise<T | null>; run(): Promise<unknown> }
interface Db { prepare(sql: string): Stmt }
export interface MailEnv { RESEND_API_KEY?: string; EMAIL_FROM?: string }

export const CODE_TABLE = `CREATE TABLE IF NOT EXISTS email_codes (
  email TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL,           -- SHA-256 of the email and the code
  expires INTEGER NOT NULL,          -- ms since epoch
  tries INTEGER NOT NULL DEFAULT 0,  -- wrong guesses at this code
  sent_at INTEGER NOT NULL,
  sends INTEGER NOT NULL,            -- codes sent in the current hour
  window_start INTEGER NOT NULL
)`

const CODE_FOR = 10 * 60_000
const RESEND_AFTER = 60_000
const MAX_SENDS_PER_HOUR = 5
const MAX_TRIES = 5

export class CodeError extends Error {
  constructor(public status: number, message: string, public code: string) { super(message) }
}

export const codesOn = (env: MailEnv) => Boolean(env.RESEND_API_KEY?.trim())

const sha256 = async (s: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((x) => x.toString(16).padStart(2, '0')).join('')
const newCode = () => String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, '0')

interface CodeRow { code_hash: string; expires: number; tries: number; sent_at: number; sends: number; window_start: number }

/** Emails a fresh code, unless one went out less than a minute ago. Returns the seconds to wait before another can be sent. */
export async function sendCode(env: MailEnv, db: Db, email: string, name: string, purpose: 'signup' | 'reset' = 'signup'): Promise<number> {
  const now = Date.now()
  const row = await db.prepare('SELECT * FROM email_codes WHERE email = ?').bind(email).first<CodeRow>()
  if (row && now - row.sent_at < RESEND_AFTER && row.expires > now) return Math.ceil((RESEND_AFTER - (now - row.sent_at)) / 1000)
  const fresh = !row || now - row.window_start > 3_600_000
  const sends = fresh ? 1 : row.sends + 1
  if (sends > MAX_SENDS_PER_HOUR) throw new CodeError(429, 'Too many codes were sent to this email. Please wait an hour and try again.', 'code_limit')

  const code = newCode()
  const first = name.trim().split(/\s+/)[0] || 'there'
  const what = purpose === 'reset' ? 'password reset code' : 'sign-up code'
  const ignore = purpose === 'reset' ? 'If you didn\'t ask to reset your DearIvy password, you can ignore this email. Your password stays the same.'
    : 'If you didn\'t try to make a DearIvy account, you can ignore this email.'
  let r: Response
  try {
    r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY!.trim()}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: env.EMAIL_FROM?.trim() || 'DearIvy <no-reply@dearivy.site>',
        to: [email],
        subject: `${code} is your DearIvy code`,
        text: `Hi ${first},\n\nYour DearIvy ${what} is ${code}. It expires in 10 minutes.\n\n${ignore}\n\nDearIvy\nhttps://dearivy.site`,
        html: `<div style="font-family:system-ui,sans-serif;color:#1f2a24;max-width:420px">
<p>Hi ${first.replace(/[<>&"]/g, '')},</p>
<p>Your DearIvy ${what} is</p>
<p style="font-size:32px;font-weight:700;letter-spacing:8px;margin:8px 0 16px">${code}</p>
<p>It expires in 10 minutes. ${ignore}</p>
<p style="color:#6b7a72">DearIvy · <a href="https://dearivy.site" style="color:#3f7d5c">dearivy.site</a></p></div>`,
      }),
    })
  } catch { throw new CodeError(503, 'DearIvy couldn’t send the code just now. Please try again.', 'mail_failed') }
  if (!r.ok) {
    console.error('Resend', r.status, await r.text().catch(() => ''))
    throw new CodeError(503, 'DearIvy couldn’t send the code just now. Please try again.', 'mail_failed')
  }
  await db.prepare(`INSERT INTO email_codes (email, code_hash, expires, tries, sent_at, sends, window_start) VALUES (?1, ?2, ?3, 0, ?4, ?5, ?6)
    ON CONFLICT(email) DO UPDATE SET code_hash = ?2, expires = ?3, tries = 0, sent_at = ?4, sends = ?5, window_start = ?6`)
    .bind(email, await sha256(`${email}:${code}`), now + CODE_FOR, now, sends, fresh ? now : row.window_start).run()
  return Math.ceil(RESEND_AFTER / 1000)
}

/** Checks a typed code. Throws when it is wrong or used up; the row is removed once the account is made. */
export async function checkCode(db: Db, email: string, code: string) {
  const row = await db.prepare('SELECT * FROM email_codes WHERE email = ?').bind(email).first<CodeRow>()
  if (!row || row.expires < Date.now() || row.tries >= MAX_TRIES) throw new CodeError(400, 'That code has expired. Send a new one.', 'code_expired')
  const typed = code.replace(/\D/g, '')
  if (typed.length !== 6 || await sha256(`${email}:${typed}`) !== row.code_hash) {
    await db.prepare('UPDATE email_codes SET tries = tries + 1 WHERE email = ?').bind(email).run()
    throw new CodeError(400, row.tries + 1 >= MAX_TRIES ? 'Too many wrong codes. Send a new one.' : 'That code isn’t right. Check the email and try again.', 'bad_code')
  }
}

export const forgetCode = (db: Db, email: string) => db.prepare('DELETE FROM email_codes WHERE email = ?').bind(email).run()
