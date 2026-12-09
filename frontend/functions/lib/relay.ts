// The phone link's relay: a laptop and its paired phone post short messages to a private, randomly named channel
// and listen on the same channel (src/phone/link.ts and remember.ts).
//   POST /api/relay/:channel       post one message (plain text, at most 4 KB)
//   GET  /api/relay/:channel/sse   listen: a Server-Sent Events stream of { event: 'message', message } objects
//
// Messages are kept in D1 for ten minutes. A listener's stream checks for new ones every second and closes after
// 25 seconds, and the browser's EventSource opens it again by itself, sending the id of the last message it had
// (or, on a channel that has been quiet, the id the stream started at), so nothing is missed in between.
// Keeping each stream short keeps a request well inside the Workers limits.

interface D1Stmt {
  bind(...values: unknown[]): D1Stmt
  first<T>(): Promise<T | null>
  all<T>(): Promise<{ results: T[] }>
  run(): Promise<unknown>
}
interface D1Database { prepare(sql: string): D1Stmt }

export const RELAY_TABLES = [
  'CREATE TABLE IF NOT EXISTS relay (id INTEGER PRIMARY KEY AUTOINCREMENT, channel TEXT NOT NULL, body TEXT NOT NULL, at INTEGER NOT NULL)',
  'CREATE INDEX IF NOT EXISTS relay_channel ON relay (channel, id)',
]

const CHANNEL = /^dearivy-(home-)?[0-9a-f]{16,64}$/
const MAX_BODY = 4096
const KEEP_MS = 10 * 60_000
const STREAM_MS = 25_000
const POLL_MS = 1000
const CATCH_UP_MS = 3000 // a new listener also gets the last few seconds, in case it opened just after a message

const text = (s: string, status: number, headers: Record<string, string>) =>
  new Response(s, { status, headers: { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store', ...headers } })

type Msg = { id: number; body: string }

export async function relayRoute(db: D1Database, req: Request, path: string, cors: Record<string, string>, waitUntil?: (p: Promise<unknown>) => void): Promise<Response | null> {
  const m = /^relay\/([^/]+)(\/sse)?$/.exec(path)
  if (!m) return null
  const channel = m[1]
  if (!CHANNEL.test(channel)) return text('Unknown channel.', 400, cors)

  if (!m[2] && req.method === 'POST') {
    const body = await req.text()
    if (!body || body.length > MAX_BODY) return text('Message too long.', 413, cors)
    const now = Date.now()
    await db.prepare('INSERT INTO relay (channel, body, at) VALUES (?, ?, ?)').bind(channel, body, now).run()
    if (Math.random() < 0.05) await db.prepare('DELETE FROM relay WHERE at < ?').bind(now - KEEP_MS).run()
    return text('ok', 200, cors)
  }

  if (m[2] && req.method === 'GET') {
    const resumeFrom = Number(req.headers.get('Last-Event-ID'))
    let last = Number.isFinite(resumeFrom) && resumeFrom > 0 ? resumeFrom : null
    const started = Date.now()
    const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>()
    const writer = writable.getWriter()
    const enc = new TextEncoder()
    const send = (s: string) => writer.write(enc.encode(s))

    const run = async () => {
      try {
        await send('retry: 500\n\n')
        while (Date.now() - started < STREAM_MS) {
          // A new listener starts at the newest message, plus the last few seconds on its channel.
          const top = last === null ? (await db.prepare('SELECT MAX(id) AS id FROM relay').first<{ id: number | null }>())?.id ?? 0 : 0
          const rows = last === null
            ? (await db.prepare('SELECT id, body FROM relay WHERE channel = ? AND at >= ? ORDER BY id').bind(channel, started - CATCH_UP_MS).all<Msg>()).results
            : (await db.prepare('SELECT id, body FROM relay WHERE channel = ? AND id > ? ORDER BY id').bind(channel, last).all<Msg>()).results
          const fresh = last === null
          if (last === null) last = top
          for (const r of rows) {
            await send(`id: ${r.id}\ndata: ${JSON.stringify({ event: 'message', message: r.body })}\n\n`)
            last = Math.max(last, r.id)
          }
          // A quiet channel still gets a place to resume from, so a slow reconnect misses nothing posted meanwhile.
          if (fresh && !rows.length) await send(`id: ${last}\n\n`)
          await new Promise((res) => setTimeout(res, POLL_MS))
        }
      } catch { /* the listener went away */ }
      try { await writer.close() } catch { /* already closed */ }
    }
    const going = run()
    waitUntil?.(going)
    return new Response(readable, {
      headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no', ...cors },
    })
  }

  return text('Not found.', 404, cors)
}
