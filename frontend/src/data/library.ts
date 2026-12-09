// The student's own study material: files they upload and files imported from Google Classroom.
// The text read from each file is kept in this browser's IndexedDB, one library per account (or one for
// guests), and for a logged-in student also with their account online, so their notes are there on every
// device (see "notes online" below). The original file is not kept, only its text, its slides and, for
// pictures, a small copy of the picture.
import { useSyncExternalStore } from 'react'
import { extract, kindOf, MAX_BYTES, type Block, type Extracted, type FileKind, type SlideText } from '../lib/extract'
import { currentUser, meRequest, notesRequest } from './authApi'
import { draftLocal } from '../learning/cards'
import { readDrafts, type DraftCard, type Tier } from '../learning/cardRules'
import { learnerNow } from '../learning/learner'
import type { Note, StudyCard } from './mock'
import type { ReviewCard } from './sample'

// blocks holds the part in reading order with its subheadings, lists and pictures; paragraphs is its plain text,
// for search and cards. Notes read before blocks existed have paragraphs only.
export interface Section { title: string; paragraphs: string[]; blocks?: Block[] }
/**
 * A study card of a note. ai: drafted by the card server's language model; own: written by the student
 * (origin STUDENT, Section 4.8.1, not checked); otherwise drafted on the device. edited: changed by the student.
 */
export interface GenCard { id: number; tier: Tier; question: string; answer: string; hint: string; section: number; ai?: boolean; own?: boolean; edited?: boolean }

export interface Material {
  id: string
  num: number // numeric base for section and card ids
  owner: string
  title: string
  topic: string // the Classroom course, or "My notes"
  kind: FileKind
  source: 'upload' | 'classroom'
  origin?: { course: string; post: string; link?: string; driveId?: string }
  fileName: string
  size: number
  addedAt: string
  status: 'reading' | 'ready' | 'failed'
  step?: string
  error?: string
  sections: Section[]
  slides: SlideText[]
  cards: GenCard[]
  image?: string
  /** Reader version. Notes read before parts and pictures were added have none. */
  v?: number
  /** Parts the student has marked as read (indexes into sections). */
  read?: number[]
  /** When the student last changed the note (renamed it, edited a card, read a part). Notes without one use addedAt. */
  updatedAt?: string
  /** The note is saved online as it is here. */
  synced?: boolean
  /** Parts whose cards were drafted by the card server (indexes into sections). */
  aiParts?: number[]
}

const READER_V = 2

// ---------- turning extracted text into parts and cards ----------

const words = (s: string) => s.split(/\s+/).filter(Boolean).length
// A picture takes about as long to look at as a short paragraph.
const weight = (b: Block) => (b.image ? 40 : words(b.text))
const sizeOf = (bs: Block[]) => bs.reduce((n, b) => n + weight(b), 0)
const MIN_WORDS = 180 // smaller parts join the next one
const AIM_WORDS = 250 // headings are used as part breaks at the deepest level that gives parts about this long
const MAX_WORDS = 1800 // longer parts are cut at a subheading or paragraph

interface Draft { title: string; blocks: Block[] }

/**
 * Splits a note into parts along its own structure. The heading level that becomes a part is the
 * deepest one whose parts average a good reading length (about one sitting); deeper headings stay
 * inside the part as subheadings. Tiny parts (a slide or two, a heading with one line) join the next,
 * and very long ones are cut at a subheading.
 */
export function toSections(title: string, given: Block[]): Section[] {
  // A biggest heading used only once, at the very top, is the document's title rather than a part.
  const heads = given.filter((b) => b.heading && (b.level ?? 1) >= 1)
  const top = Math.min(...heads.map((b) => b.level ?? 1))
  const topOnes = heads.filter((b) => (b.level ?? 1) === top)
  const blocks = topOnes.length === 1 && heads.length > 1 && given.findIndex((b) => b.heading) === given.indexOf(topOnes[0]) && !given.some((b) => b.level === 0)
    ? given.map((b) => (b === topOnes[0] ? { ...b, level: 0 } : b)) : given
  const total = sizeOf(blocks)
  const levels = [...new Set(blocks.filter((b) => b.heading && (b.level ?? 1) >= 1).map((b) => b.level ?? 1))].sort((a, b) => a - b)
  const count = (l: number) => 1 + blocks.filter((b) => b.heading && (b.level ?? 1) >= 1 && (b.level ?? 1) <= l).length
  const fits = levels.filter((l) => total / count(l) >= AIM_WORDS && count(l) <= 40)
  const split = fits.length ? fits[fits.length - 1] : levels[0]

  // 1. Cut at the chosen headings. The document title (level 0) names the first part.
  const docTitle = blocks.find((b) => b.heading && b.level === 0)?.text
  let parts: Draft[] = [{ title: docTitle || title, blocks: [] }]
  for (const b of blocks) {
    const lvl = b.level ?? 1
    if (b.heading && lvl === 0) continue
    if (b.heading && split !== undefined && lvl <= split) {
      const cur = parts[parts.length - 1]
      if (!cur.blocks.length && parts.length > 1) cur.title = `${cur.title}: ${b.text}`
      else if (!cur.blocks.length) cur.title = b.text
      else parts.push({ title: b.text, blocks: [] })
      continue
    }
    parts[parts.length - 1].blocks.push(b)
  }
  parts = parts.filter((p) => p.blocks.length)

  // 2. Join small parts to the next one; the joined part's title becomes a subheading.
  const joined: Draft[] = []
  for (const p of parts) {
    const prev = joined[joined.length - 1]
    if (prev && sizeOf(prev.blocks) < MIN_WORDS && sizeOf(prev.blocks) + sizeOf(p.blocks) <= MAX_WORDS) {
      // A near-empty part (a title slide) hands its place to the part that follows.
      if (sizeOf(prev.blocks) < 40) { prev.blocks.push(...p.blocks); prev.title = p.title }
      else prev.blocks.push({ text: p.title, heading: true, level: 2 }, ...p.blocks)
    } else joined.push({ title: p.title, blocks: [...p.blocks] })
  }
  const last = joined[joined.length - 1]
  if (joined.length > 1 && sizeOf(last.blocks) < MIN_WORDS / 2) {
    joined[joined.length - 2].blocks.push({ text: last.title, heading: true, level: 2 }, ...last.blocks)
    joined.pop()
  }

  // 3. Cut very long parts, preferring a subheading as the place to cut.
  const out: Draft[] = []
  for (const p of joined) {
    if (sizeOf(p.blocks) <= MAX_WORDS) { out.push(p); continue }
    let cur: Draft = { title: p.title, blocks: [] }
    for (const b of p.blocks) {
      const n = sizeOf(cur.blocks)
      if ((b.heading && n >= 600) || (!b.heading && n >= 1100)) {
        out.push(cur)
        cur = b.heading ? { title: b.text, blocks: [] } : { title: `${p.title} (continued)`, blocks: [] }
        if (b.heading) continue
      }
      cur.blocks.push(b)
    }
    if (cur.blocks.length) out.push(cur)
  }
  if (!out.length) out.push({ title, blocks: blocks.filter((b) => b.level !== 0) })

  return out.map((p) => ({ title: p.title, blocks: p.blocks, paragraphs: p.blocks.filter((b) => b.text && !b.heading).map((b) => b.text) }))
}

const MAX_CARDS = 1000 // card ids are num * 1000 + 0 … 999

const toGen = (d: DraftCard, id: number, section: number, ai = false): GenCard =>
  ({ id, tier: d.tier, question: d.question, answer: d.answer, hint: d.hint, section, ...(ai ? { ai } : {}) })

/** The device's own cards for every part (see learning/cards.ts); the card server's replace them later. */
export function makeCards(num: number, sections: Section[]): GenCard[] {
  const cards: GenCard[] = []
  sections.forEach((s, si) => {
    for (const d of draftLocal(s.title, s.paragraphs)) if (cards.length < MAX_CARDS) cards.push(toGen(d, num * 1000 + cards.length, si))
  })
  return cards
}

export function build(m: Pick<Material, 'num' | 'title'>, x: Extracted): Pick<Material, 'sections' | 'slides' | 'cards' | 'image'> {
  const sections = toSections(m.title, x.blocks)
  return { sections, slides: x.slides, cards: makeCards(m.num, sections), image: x.image }
}

// ---------- shapes the study modes already use ----------

export function toNote(m: Material): Note {
  const byPart = (i: number): StudyCard[] => m.cards.filter((c) => c.section === i)
    .map((c) => ({ id: c.id, tier: c.tier, question: c.question, answer: c.answer, hint: c.hint }))
  return { id: m.num, topic: topicName(m), title: m.title, subChapters: m.sections.map((s, i) => ({ id: m.num * 100 + i, title: s.title, paragraphs: s.paragraphs, blocks: s.blocks, cards: byPart(i) })) }
}

export function toReview(ms: Material[]): ReviewCard[] {
  return ms.filter((m) => m.status === 'ready').flatMap((m) => m.cards.map((c) => ({
    id: c.id, topic: topicName(m), tier: c.tier, question: c.question, answer: c.answer, hint: c.hint,
  })))
}

export const MY_NOTES = 'My notes'
/** The topic a file's cards count towards: its Classroom course, or the file itself for the student's own notes. */
export const topicName = (m: Pick<Material, 'topic' | 'title'>) => (m.topic === MY_NOTES ? m.title : m.topic)

// ---------- storage (IndexedDB) ----------

const DB = 'dearivy'
const STORE = 'materials'
let dbp: Promise<IDBDatabase> | null = null
function db(): Promise<IDBDatabase> {
  dbp ??= new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1)
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' })
    r.onsuccess = () => res(r.result)
    r.onerror = () => rej(r.error)
  })
  return dbp
}
async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const d = await db()
  return new Promise((res, rej) => {
    const t = d.transaction(STORE, mode)
    const r = fn(t.objectStore(STORE))
    t.oncomplete = () => res(r ? r.result : undefined)
    t.onerror = () => rej(t.error)
    t.onabort = () => rej(t.error ?? new Error('Storage is full'))
  })
}

let owner = 'guest'
let items: Material[] = []
const listeners = new Set<() => void>()
const emit = () => { items = [...items]; listeners.forEach((l) => l()) }
const GUEST = 'guest'

async function loadLocal(id: string): Promise<Material[]> {
  const xs = (await tx<Material[]>('readonly', (s) => s.getAll())) ?? []
  // Notes read by the old reader are cleared so they can be added again with parts and pictures.
  const old = xs.filter((m) => (m.v ?? 1) < READER_V)
  if (old.length) await tx('readwrite', (s) => { old.forEach((m) => s.delete(m.id)) })
  return xs.filter((m) => m.owner === id && (m.v ?? 1) >= READER_V)
}

/**
 * Switches the library to an account's materials (or the guest library). For an account, the notes on
 * this device show at once, then are brought in step with the ones saved online (see sync below).
 */
export async function setLibraryOwner(id: string) {
  const from = owner
  owner = id
  try {
    let xs = await loadLocal(id)
    // Notes added while looking around as a guest join the account the student then logs in to, and go online with it.
    if (from === GUEST && id !== GUEST) {
      const guestNotes = (await loadLocal(GUEST)).filter((m) => m.status === 'ready')
      if (guestNotes.length) {
        const moved = guestNotes.map((m) => ({ ...m, owner: id, synced: false }))
        await tx('readwrite', (s) => { moved.forEach((m) => s.put(m)) })
        xs = [...xs, ...moved]
      }
    }
    if (owner !== id) return
    // A file still being read when the page closed can't finish now.
    items = xs.sort((a, b) => a.addedAt.localeCompare(b.addedAt))
      .map((m) => (m.status === 'reading' ? { ...m, status: 'failed', error: 'Reading stopped when the page closed. Remove it and add it again.' } : m))
  } catch { items = [] }
  emit()
  if (id !== GUEST) void sync().then(improveSoon)
}

export function useLibrary(): Material[] {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l) }, () => items)
}
export const libraryNow = () => items

/** Saves a note on this device only. */
async function persist(m: Material) {
  try { await tx('readwrite', (s) => s.put(m)) } catch { patch(m.id, { status: 'failed', error: 'This browser’s storage is full, so the note could not be saved.' }) }
}
function patch(id: string, p: Partial<Material>) {
  items = items.map((m) => (m.id === id ? { ...m, ...p } : m))
  emit()
  return items.find((m) => m.id === id)
}
/** A change made by the student: saved on this device and, for an account, online. */
function change(id: string, p: Partial<Material>) {
  const m = patch(id, { ...p, updatedAt: new Date().toISOString() })
  if (!m) return
  void persist(m)
  push(m)
}

export async function removeMaterial(id: string) {
  const m = items.find((x) => x.id === id)
  items = items.filter((x) => x.id !== id)
  emit()
  try { await tx('readwrite', (s) => s.delete(id)) } catch { /* already gone */ }
  if (m && m.owner !== GUEST && m.status === 'ready') {
    pendingDeletes(m.owner, [...pendingDeletes(m.owner), id])
    void flushDeletes(m.owner)
  }
}

/** Deletes every material of an account on this device (when the account is deleted; the server deletes its copies). */
export async function clearLibrary(id: string) {
  try {
    const xs = (await tx<Material[]>('readonly', (s) => s.getAll())) ?? []
    await tx('readwrite', (s) => { xs.filter((m) => m.owner === id).forEach((m) => s.delete(m.id)) })
  } catch { /* nothing stored */ }
  pendingDeletes(id, [])
  if (owner === id) { items = []; emit() }
}

// ---------- notes online, with the student's account ----------
//
// Every note of a logged-in student is also kept on DearIvy's server (functions/lib/notes.ts), so it is there
// on any device they log in on. This device's copy in IndexedDB still opens first and works offline; sync()
// then brings the two in step:
//   - a note only online is downloaded, and one changed online since is downloaded again;
//   - a note only here that never went online (made offline, in a guest visit, or before notes were kept
//     online) is uploaded, so nothing a student already had is lost on their first log-in;
//   - a note that was online but has gone was removed on another device, so it goes here too.
// Changes are uploaded as they happen. If two devices change the same note, the later change wins.
// Sync runs on log-in, when the app comes back into view or online, and every minute while it is open.

const DELETES = 'dearivy.notes.deleted.v1'
function pendingDeletes(id: string, next?: string[]): string[] {
  let all: Record<string, string[]> = {}
  try { all = JSON.parse(localStorage.getItem(DELETES) ?? '{}') as Record<string, string[]> } catch { /* start again */ }
  if (next) {
    if (next.length) all[id] = [...new Set(next)]; else delete all[id]
    try { localStorage.setItem(DELETES, JSON.stringify(all)) } catch { /* storage full: tried again next time */ }
  }
  return all[id] ?? []
}

async function flushDeletes(id: string) {
  for (const noteId of pendingDeletes(id)) {
    try {
      const r = await notesRequest(`/${noteId}`, { method: 'DELETE' })
      if (!r || !r.ok) return
      pendingDeletes(id, pendingDeletes(id).filter((x) => x !== noteId))
    } catch { return } // offline: tried again on the next sync
  }
}

// What goes online: the note as kept here, less what only matters on this device.
const wire = (m: Material) => { const { synced: _s, step: _t, ...rest } = m; return JSON.stringify(rest) }
const signedInAs = (id: string) => id !== GUEST && currentUser()?.id === id
let syncNotice: string | null = null
const noticeListeners = new Set<() => void>()
const setNotice = (n: string | null) => { if (n !== syncNotice) { syncNotice = n; noticeListeners.forEach((l) => l()) } }
/** A problem keeping notes online (a note too big, the online space full), or null. */
export function useSyncNotice(): string | null {
  return useSyncExternalStore((l) => { noticeListeners.add(l); return () => noticeListeners.delete(l) }, () => syncNotice)
}

const pushing = new Map<string, number>()
/** Uploads a note shortly after a change (a few quick edits go up once). */
function push(m: Material) {
  if (!signedInAs(m.owner) || m.status !== 'ready') return
  window.clearTimeout(pushing.get(m.id))
  pushing.set(m.id, window.setTimeout(() => { pushing.delete(m.id); void upload(m.id) }, 600))
}

async function upload(id: string): Promise<void> {
  const m = items.find((x) => x.id === id)
  if (!m || !signedInAs(m.owner) || m.status !== 'ready') return
  const updated = m.updatedAt ?? m.addedAt
  let r: Response | null
  try { r = await notesRequest(`/${m.id}?updated=${encodeURIComponent(new Date(updated).toISOString())}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: wire(m) }) } catch { return }
  if (!r) return
  if (r.ok) {
    const now = items.find((x) => x.id === id)
    // Mark it as online, unless it changed again while uploading (that change uploads next).
    if (now && (now.updatedAt ?? now.addedAt) === updated) { const done = patch(id, { synced: true }); if (done) void persist(done) }
    return
  }
  if (r.status === 409) { await download(m.owner, id); return } // changed later on another device
  if (r.status === 413) {
    const out = (await r.json().catch(() => null)) as { error?: string } | null
    setNotice(`“${m.title}” is kept on this device only. ${out?.error ?? ''}`.trim())
  }
}

async function download(ownerId: string, id: string): Promise<void> {
  let r: Response | null
  try { r = await notesRequest(`/${id}`) } catch { return }
  if (!r || !r.ok || owner !== ownerId) return
  let m: Material
  try { m = JSON.parse(await r.text()) as Material } catch { return }
  if (!m || m.id !== id || !Array.isArray(m.sections) || owner !== ownerId) return
  const got: Material = { ...m, owner: ownerId, synced: true, status: 'ready', step: undefined }
  items = items.some((x) => x.id === id) ? items.map((x) => (x.id === id ? got : x)) : [...items, got].sort((a, b) => a.addedAt.localeCompare(b.addedAt))
  emit()
  await persist(got)
}

let running: Promise<void> | null = null
let again = false
/** Brings this device's notes in step with the ones saved online. */
export function sync(): Promise<void> {
  if (running) { again = true; return running }
  running = (async () => {
    try {
      do { again = false; await syncOnce(owner) } while (again)
    } finally { running = null }
  })()
  return running
}

async function syncOnce(id: string) {
  if (!signedInAs(id)) return
  await flushDeletes(id)
  let r: Response | null
  try { r = await notesRequest('') } catch { return }
  if (!r || !r.ok || owner !== id) return
  const online = ((await r.json().catch(() => null)) as { notes?: { id: string; updated: string }[] } | null)?.notes
  if (!online || owner !== id) return
  const there = new Map(online.map((n) => [n.id, n.updated]))
  const gone = new Set(pendingDeletes(id))
  for (const n of online) {
    if (gone.has(n.id)) continue
    const here = items.find((m) => m.id === n.id)
    const mine = here ? Date.parse(here.updatedAt ?? here.addedAt) : 0
    if (!here || here.status !== 'ready' || Date.parse(n.updated) > mine) await download(id, n.id)
    else if (mine > Date.parse(n.updated) || !here.synced) await upload(n.id)
    if (owner !== id) return
  }
  for (const m of items.filter((x) => x.status === 'ready' && !there.has(x.id))) {
    if (owner !== id) return
    if (m.synced) {
      // Removed on another device.
      items = items.filter((x) => x.id !== m.id)
      emit()
      try { await tx('readwrite', (s) => s.delete(m.id)) } catch { /* already gone */ }
    } else await upload(m.id)
  }
}

if (typeof window !== 'undefined') {
  const later = () => { if (document.visibilityState === 'visible') void sync() }
  document.addEventListener('visibilitychange', later)
  window.addEventListener('online', later)
  window.setInterval(later, 60_000)
}

const newNum = () => 1_000_000 + Math.floor(Math.random() * 8_000_000_000)

/**
 * Adds a file to the library and reads it. `load` fetches the file's bytes, for files that live
 * elsewhere (Google Drive); local uploads pass the File itself.
 */
export async function addMaterial(opts: {
  name: string; size: number; mime?: string; kind?: FileKind
  source: Material['source']; topic?: string; origin?: Material['origin']
  load: Blob | (() => Promise<{ blob: Blob; kind?: FileKind }>)
}): Promise<Material> {
  const kind = opts.kind ?? kindOf(opts.name, opts.mime)
  const title = opts.name.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim() || 'Untitled'
  const m: Material = {
    id: Math.random().toString(36).slice(2, 12), num: newNum(), owner, title, topic: opts.topic || MY_NOTES, kind: kind ?? 'text',
    source: opts.source, origin: opts.origin, fileName: opts.name, size: opts.size, addedAt: new Date().toISOString(),
    v: READER_V, status: 'reading', step: 'Opening the file', sections: [], slides: [], cards: [],
  }
  items = [...items, m]
  emit()
  if (!kind) return fail(m.id, 'DearIvy can’t read this kind of file yet. Try PDF, Word (.docx), PowerPoint (.pptx), a picture or a text file.')
  try {
    let blob: Blob, k: FileKind = kind
    if (opts.load instanceof Blob) blob = opts.load
    else { patch(m.id, { step: 'Downloading' }); const r = await opts.load(); blob = r.blob; k = r.kind ?? kind }
    const x = await extract(blob, k, (step) => patch(m.id, { step }))
    const done = patch(m.id, { ...build(m, x), kind: k, size: blob.size || m.size, status: 'ready', step: undefined, updatedAt: new Date().toISOString() })!
    await persist(done)
    push(done)
    improveSoon()
    return items.find((i) => i.id === m.id) ?? done
  } catch (e) {
    return fail(m.id, (e as Error).message || 'This file could not be read.')
  }
}

function fail(id: string, error: string): Material {
  const m = patch(id, { status: 'failed', error, step: undefined })!
  void persist(m)
  return m
}

export function renameMaterial(id: string, title: string) {
  change(id, { title })
}

/** Marks a part of a note as read, on every device the student uses. */
export function markRead(num: number, section: number) {
  const m = items.find((x) => x.num === num)
  if (!m || m.read?.includes(section)) return
  change(m.id, { read: [...(m.read ?? []), section].sort((a, b) => a - b) })
}

/** Marks every part as unread again (when the student resets their learning progress), or only one topic's. */
export function clearReads(topic?: string) {
  items.filter((m) => m.read?.length && (topic === undefined || topicName(m) === topic)).forEach((m) => change(m.id, { read: [] }))
}

/** The student's own version of a card (status EDITED): used from then on. */
export function editCard(id: string, cardId: number, edit: { question: string; answer: string }) {
  const m = items.find((x) => x.id === id)
  if (!m) return
  change(id, { cards: m.cards.map((c) => (c.id === cardId ? { ...c, ...edit, edited: true } : c)) })
}

/** A card the student writes themselves (origin STUDENT). Returns false when the note has no room for more. */
export function addOwnCard(id: string, card: { section: number; tier: Tier; question: string; answer: string; hint: string }): boolean {
  const m = items.find((x) => x.id === id)
  if (!m) return false
  const used = new Set(m.cards.map((c) => c.id - m.num * 1000))
  let k = 0
  while (used.has(k)) k++
  if (k >= MAX_CARDS) return false
  const own: GenCard = { id: m.num * 1000 + k, ...card, own: true }
  change(id, { cards: [...m.cards, own].sort((a, b) => a.section - b.section || a.tier - b.tier) })
  return true
}

export function dropCard(id: string, cardId: number) {
  const m = items.find((x) => x.id === id)
  if (!m) return
  change(id, { cards: m.cards.filter((c) => c.id !== cardId) })
}

/** Adds the files a student picked or dropped. Returns a warning for files that are too big, or null. */
export function uploadFiles(files: FileList | File[]): string | null {
  const xs = [...files]
  const big = xs.filter((f) => f.size > MAX_BYTES)
  xs.filter((f) => f.size <= MAX_BYTES).forEach((f) => void addMaterial({ name: f.name, size: f.size, mime: f.type, source: 'upload', load: f }))
  return big.length ? `${big.map((f) => f.name).join(', ')} ${big.length > 1 ? 'are' : 'is'} over 40 MB. Try splitting ${big.length > 1 ? 'them' : 'it'} into smaller files.` : null
}

// ---------- cards from the card server ----------
//
// A note gets the device's own cards as soon as it is read. For a logged-in student, the card server
// (functions/lib/cards.ts) then drafts better ones, one part at a time in the background, and they replace
// the device's cards of that part. Cards the student has already rated stay, so no progress is lost.
// Notes added before this get their cards the same way. If the server can't draft cards (not set up,
// offline, or the hourly limit reached), the device's cards stay and it tries again on the next visit.

let improving = false
let serverOff = false
let improveTimer: number | undefined
/** Starts drafting cards with the card server shortly, for every note that still needs them. */
export function improveSoon() {
  window.clearTimeout(improveTimer)
  improveTimer = window.setTimeout(() => void improveAll(), 1500)
}

const partText = (s: Section) => s.paragraphs.join('\n').slice(0, 16_000)
const needsCards = (m: Material) => m.status === 'ready' && m.sections.some((s, i) => !m.aiParts?.includes(i) && partText(s).split(/\s+/).length > 30)

async function improveAll() {
  if (improving || serverOff) return
  improving = true
  try {
    for (;;) {
      const who = owner
      if (!signedInAs(who)) return
      const m = items.find((x) => x.owner === who && needsCards(x))
      if (!m || !(await improveNote(m.id))) return
    }
  } finally { improving = false }
}

/** Drafts server cards for the parts of one note that need them. Returns false when the server can't help now. */
async function improveNote(id: string): Promise<boolean> {
  const first = items.find((x) => x.id === id)
  if (!first) return true
  for (let i = 0; i < first.sections.length; i++) {
    const m = items.find((x) => x.id === id)
    if (!m || m.status !== 'ready' || owner !== m.owner) return true
    if (m.aiParts?.includes(i)) continue
    const s = m.sections[i]
    if (partText(s).split(/\s+/).length <= 30) { change(id, { aiParts: [...(m.aiParts ?? []), i] }); continue }
    let r: Response | null
    try { r = await meRequest('/cards', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: s.title, text: partText(s) }) }) } catch { return false }
    if (!r) return false
    if (!r.ok) {
      if (r.status === 503) serverOff = true
      if (r.status === 400 || r.status === 413) { const n = items.find((x) => x.id === id); if (n) change(id, { aiParts: [...(n.aiParts ?? []), i] }); continue }
      return false
    }
    const drafts = readDrafts(await r.json().catch(() => null))
    const now = items.find((x) => x.id === id)
    if (!now) return true
    const rated = learnerNow().cards
    // Keep this part's cards that have been rated, written or edited by the student; the rest give way to the new ones.
    const keep = now.cards.filter((c) => c.section !== i || rated[c.id] || c.own || c.edited)
    if (!drafts.length) { change(id, { aiParts: [...(now.aiParts ?? []), i] }); continue }
    const used = new Set(keep.map((c) => c.id - now.num * 1000))
    const fresh: GenCard[] = []
    let k = 0
    for (const d of drafts) {
      while (used.has(k)) k++
      if (k >= MAX_CARDS) break
      used.add(k)
      fresh.push(toGen(d, now.num * 1000 + k, i, true))
    }
    const cards = [...keep, ...fresh].sort((a, b) => a.section - b.section || a.tier - b.tier)
    change(id, { cards, aiParts: [...(now.aiParts ?? []), i].sort((a, b) => a - b) })
  }
  return true
}
