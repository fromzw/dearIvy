// Each student's notes, kept with their account so they follow the student to any device.
//   GET    /api/me/notes        the student's notes: id, last change and size of each
//   GET    /api/me/notes/:id    one note, as the JSON the app saved
//   PUT    /api/me/notes/:id    save a note (?updated= the time of the change on the device)
//   DELETE /api/me/notes/:id    remove a note
//   GET    /api/me/learner      the student's learner model: { updated, data } (data null when none is saved)
//   PUT    /api/me/learner      save it (?updated= the time of this copy, &base= the copy it was made from)
//
// A note is the text the app read from a file, split into parts, with its study cards, slides, small
// pictures and the parts the student has read (src/data/library.ts). Files are read on the device, so the
// server only stores that JSON. It isn't parsed here: Workers on the free plan get a few milliseconds of
// CPU per request, which a large JSON.parse can use up. The text is stored as it came, in pieces small
// enough for a D1 row (at most 2 MB each), and sent back joined.
//
// Two devices can change the same note: the change made last wins. A save older than the copy already
// stored is refused with 409, and the device then takes the stored copy.
//
// The learner model (src/learning/learner.ts: mastery, card schedules, review log) is one document per
// student, kept in the same tables under its own id. Each save names the copy it was made from, and is
// refused with 409 if another device saved in between; the device then joins the two copies
// (mergeLearner) and saves again, so ratings made on two devices are all kept.

interface D1Stmt {
  bind(...values: unknown[]): D1Stmt
  first<T>(): Promise<T | null>
  all<T>(): Promise<{ results: T[] }>
  run(): Promise<unknown>
}
interface D1Database {
  prepare(sql: string): D1Stmt
  batch(stmts: D1Stmt[]): Promise<unknown[]>
}

export const NOTE_TABLES = [
  `CREATE TABLE IF NOT EXISTS notes (
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     id TEXT NOT NULL,                  -- the note's id, made by the device that added it
     updated TEXT NOT NULL,             -- ISO time of the last change, from the device that made it
     size INTEGER NOT NULL,             -- characters of JSON
     parts INTEGER NOT NULL,            -- rows in note_parts
     PRIMARY KEY (user_id, id)
   )`,
  `CREATE TABLE IF NOT EXISTS note_parts (
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     id TEXT NOT NULL,
     n INTEGER NOT NULL,
     data TEXT NOT NULL,
     PRIMARY KEY (user_id, id, n)
   )`,
]

const PART = 500_000 // characters per row: at most 1.5 MB of UTF-8, under D1's 2 MB row limit
const MAX_NOTE = 25_000_000 // characters in one note
const MAX_TOTAL = 300_000_000 // characters across a student's notes

export class NoteError extends Error {
  constructor(public status: number, message: string, public code?: string) { super(message) }
}

const validId = (id: string) => /^[a-z0-9]{1,40}$/i.test(id)
const LEARNER = 'learner.model' // has a dot, so it can't clash with a note's id
const MAX_LEARNER = 5_000_000
const isoTime = (v: string) => /^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(v) && !Number.isNaN(Date.parse(v))

async function readText(req: Request, max: number) {
  if (Number(req.headers.get('Content-Length') ?? 0) > max * 3) throw new NoteError(413, 'This note is too big to keep online.', 'too_big')
  const text = await req.text()
  if (text.length > max) throw new NoteError(413, 'This note is too big to keep online.', 'too_big')
  if (!text.startsWith('{') || !text.trimEnd().endsWith('}')) throw new NoteError(400, 'That couldn’t be read.')
  return text
}

async function readStored(db: D1Database, userId: string, id: string): Promise<string | null> {
  const parts = await db.prepare('SELECT data FROM note_parts WHERE user_id = ? AND id = ? ORDER BY n').bind(userId, id).all<{ data: string }>()
  return parts.results.length ? parts.results.map((p) => p.data).join('') : null
}

async function store(db: D1Database, userId: string, id: string, text: string, updated: string, oldSize: number) {
  const total = await db.prepare('SELECT COALESCE(SUM(size), 0) AS n FROM notes WHERE user_id = ?').bind(userId).first<{ n: number }>()
  if ((total?.n ?? 0) - oldSize + text.length > MAX_TOTAL) throw new NoteError(413, 'Your notes have filled your online space. Remove some notes you no longer need.', 'full')
  const pieces: string[] = []
  for (let i = 0; i < text.length; i += PART) pieces.push(text.slice(i, i + PART))
  // One batch runs as one transaction, so another device never reads half a note.
  await db.batch([
    db.prepare('DELETE FROM note_parts WHERE user_id = ? AND id = ?').bind(userId, id),
    ...pieces.map((p, n) => db.prepare('INSERT INTO note_parts (user_id, id, n, data) VALUES (?, ?, ?, ?)').bind(userId, id, n, p)),
    db.prepare(`INSERT INTO notes (user_id, id, updated, size, parts) VALUES (?1, ?2, ?3, ?4, ?5)
                ON CONFLICT(user_id, id) DO UPDATE SET updated = ?3, size = ?4, parts = ?5`).bind(userId, id, updated, text.length, pieces.length),
  ])
}

/** Deletes every note of a student (with the account). */
export const deleteAllNotes = (db: D1Database, userId: string) => [
  db.prepare('DELETE FROM note_parts WHERE user_id = ?').bind(userId),
  db.prepare('DELETE FROM notes WHERE user_id = ?').bind(userId),
]

export async function notesRoute(db: D1Database, userId: string, req: Request, path: string, headers: Record<string, string>): Promise<Response | null> {
  const send = (data: unknown, status = 200) =>
    new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers } })
  const m = req.method
  if (path === 'me/notes' && m === 'GET') {
    const rows = await db.prepare('SELECT id, updated, size FROM notes WHERE user_id = ? AND id != ? ORDER BY updated').bind(userId, LEARNER).all<{ id: string; updated: string; size: number }>()
    return send({ notes: rows.results })
  }
  if (path === 'me/learner' && m === 'GET') {
    const row = await db.prepare('SELECT updated FROM notes WHERE user_id = ? AND id = ?').bind(userId, LEARNER).first<{ updated: string }>()
    const data = row ? await readStored(db, userId, LEARNER) : null
    // The model is sent back as it was stored, without parsing it (see above).
    return new Response(`{"updated":${JSON.stringify(row?.updated ?? null)},"data":${data ?? 'null'}}`,
      { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers } })
  }
  if (path === 'me/learner' && m === 'PUT') {
    const q = new URL(req.url).searchParams
    const updated = q.get('updated') ?? '', base = q.get('base') ?? ''
    if (!isoTime(updated)) throw new NoteError(400, 'Your progress couldn’t be saved. Please try again.')
    const text = await readText(req, MAX_LEARNER)
    const old = await db.prepare('SELECT updated, size FROM notes WHERE user_id = ? AND id = ?').bind(userId, LEARNER).first<{ updated: string; size: number }>()
    if ((old?.updated ?? '') !== base) return send({ error: 'Your progress changed on another device.', code: 'stale', updated: old?.updated ?? null }, 409)
    await store(db, userId, LEARNER, text, updated, old?.size ?? 0)
    return send({ ok: true, updated })
  }
  const hit = /^me\/notes\/([^/]+)$/.exec(path)
  if (!hit) return null
  const id = decodeURIComponent(hit[1])
  if (!validId(id)) throw new NoteError(400, 'That note couldn’t be found.')

  if (m === 'GET') {
    const data = await readStored(db, userId, id)
    if (data === null) throw new NoteError(404, 'That note has been removed.', 'no_note')
    return new Response(data, { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers } })
  }

  if (m === 'DELETE') {
    await db.batch([
      db.prepare('DELETE FROM note_parts WHERE user_id = ? AND id = ?').bind(userId, id),
      db.prepare('DELETE FROM notes WHERE user_id = ? AND id = ?').bind(userId, id),
    ])
    return send({ ok: true })
  }

  if (m === 'PUT') {
    const updated = new URL(req.url).searchParams.get('updated') ?? ''
    const t = Date.parse(updated)
    if (!isoTime(updated)) throw new NoteError(400, 'That note couldn’t be saved. Please try again.')
    const text = await readText(req, MAX_NOTE)

    const old = await db.prepare('SELECT updated, size FROM notes WHERE user_id = ? AND id = ?').bind(userId, id).first<{ updated: string; size: number }>()
    // A change made earlier than the stored copy lost the race: the device takes the stored copy instead.
    if (old && Date.parse(old.updated) > t) return send({ error: 'A newer copy of this note is saved.', code: 'stale', updated: old.updated }, 409)
    await store(db, userId, id, text, updated, old?.size ?? 0)
    return send({ ok: true, updated })
  }
  return null
}
