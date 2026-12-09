// Opening DearIvy on another device during a focus interval resets the interval (FR19).
//   POST /api/me/presence  { device }               this device (one browser tab or app window) has DearIvy open on screen
//   GET  /api/me/presence?device=&since=            { elsewhere, at }: whether another device of the student opened it since
//
// Each tab or app window has its own random device id, kept only for that tab (src/hooks/usePresence.ts).
// It says so when it opens, logs in or comes back on screen. The device running a focus interval asks every
// few seconds whether another one has, and if so the interval resets, as if the student had left the page.
// The phone paired for focus is not counted: its timer page never logs in.

interface D1Stmt { bind(...values: unknown[]): D1Stmt; first<T>(): Promise<T | null>; run(): Promise<unknown> }
interface D1Database { prepare(sql: string): D1Stmt }

export const PRESENCE_TABLE = `CREATE TABLE IF NOT EXISTS presence (
     user_id TEXT NOT NULL,
     device TEXT NOT NULL,    -- a random id for one tab or app window
     opened INTEGER NOT NULL, -- ms since epoch
     PRIMARY KEY (user_id, device)
   )`

const DEVICE = /^[0-9a-f]{16,64}$/
const KEEP_MS = 2 * 86_400_000

export async function presenceRoute(db: D1Database, userId: string, req: Request, b: Record<string, unknown>) {
  if (req.method === 'POST') {
    const device = typeof b.device === 'string' && DEVICE.test(b.device) ? b.device : null
    if (!device) return { ok: false }
    const now = Date.now()
    await db.prepare(
      'INSERT INTO presence (user_id, device, opened) VALUES (?1, ?2, ?3) ON CONFLICT(user_id, device) DO UPDATE SET opened = ?3',
    ).bind(userId, device, now).run()
    await db.prepare('DELETE FROM presence WHERE user_id = ? AND opened < ?').bind(userId, now - KEEP_MS).run()
    return { ok: true }
  }
  if (req.method === 'GET') {
    const q = new URL(req.url).searchParams
    const device = q.get('device') ?? ''
    const since = Number(q.get('since'))
    if (!DEVICE.test(device) || !Number.isFinite(since)) return { elsewhere: false, at: null }
    const r = await db.prepare('SELECT MAX(opened) AS at FROM presence WHERE user_id = ? AND device != ? AND opened > ?')
      .bind(userId, device, since).first<{ at: number | null }>()
    return { elsewhere: Boolean(r?.at), at: r?.at ?? null }
  }
  return null
}
