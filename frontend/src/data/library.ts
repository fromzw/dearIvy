// The student's own study material: files they upload and files imported from Google Classroom.
// Until the FastAPI notes endpoints exist (POST /notes, GET /notes), the text read from each file is
// kept in this browser's IndexedDB, one library per account (or one for guests). The original file is
// not kept, only its text, its slides and, for pictures, a small copy of the picture.
import { useSyncExternalStore } from 'react'
import { extract, kindOf, MAX_BYTES, type Block, type Extracted, type FileKind, type SlideText } from '../lib/extract'
import type { Note, StudyCard } from './mock'
import type { ReviewCard } from './sample'

export interface Section { title: string; paragraphs: string[] }
export interface GenCard { id: number; tier: 1 | 2 | 3; question: string; answer: string; hint: string; section: number }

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
}

// ---------- turning extracted text into parts and cards ----------

const words = (s: string) => s.split(/\s+/).filter(Boolean).length
const PART_WORDS = 420

/** Parts follow the file's headings; long stretches without one are split every ~400 words. */
export function toSections(title: string, blocks: Block[]): Section[] {
  const out: Section[] = []
  let cur: Section | null = null
  let count = 0
  const start = (t: string) => { cur = { title: t, paragraphs: [] }; out.push(cur); count = 0 }
  for (const b of blocks) {
    if (b.heading) {
      // A run of headings (slide titles with nothing under them) joins the previous part instead of making empty ones.
      if (!cur || count >= 60) start(b.text)
      else (cur as Section).paragraphs.push(b.text)
      continue
    }
    if (!cur || count >= PART_WORDS) start(cur ? `${title} · part ${out.length + 1}` : title)
    ;(cur as unknown as Section).paragraphs.push(b.text)
    count += words(b.text)
  }
  // Merge tiny parts into the one before so the reader isn't clicking through single lines.
  return out.filter((s) => s.paragraphs.length || s.title).reduce<Section[]>((acc, s) => {
    const prev = acc[acc.length - 1]
    if (prev && words(s.paragraphs.join(' ')) < 25 && words(prev.paragraphs.join(' ')) < PART_WORDS) prev.paragraphs.push(s.title, ...s.paragraphs)
    else acc.push(s)
    return acc
  }, [])
}

const sentences = (p: string) => p.match(/[^.!?]+[.!?]+(?=\s|$)|[^.!?]+$/g)?.map((s) => s.trim()).filter(Boolean) ?? []
const cap = (s: string) => s[0].toUpperCase() + s.slice(1)

/**
 * Draft cards from the text, the way a teacher would start: definitions become "What is …?" cards
 * (tier 1) and each part gets one "explain it in your own words" card (tier 3). The backend's
 * generation and checking pipeline replaces this once it is live.
 */
export function makeCards(num: number, sections: Section[]): GenCard[] {
  const cards: GenCard[] = []
  sections.forEach((s, si) => {
    const seen = new Set<string>()
    let n = 0
    for (const p of s.paragraphs) {
      for (const sen of sentences(p)) {
        if (n >= 5 || sen.length > 320 || sen.length < 25) continue
        const colon = p === sen && sen.match(/^([A-Za-z][\w\s()'’/-]{1,48}):\s+(.{15,})$/)
        const def = sen.match(/^(an?\s+|the\s+)?([A-Za-z][\w\s()'’/-]{1,50}?)\s+(is|are|refers to|means|is defined as|is called|describes)\s+(.{12,})$/i)
        const term = colon ? colon[1] : def && !/^(it|this|that|these|those|there|they|he|she|we|you|i|which|what|here|one|each|all|some|most)\b/i.test(def[2]) && def[2].split(' ').length <= 6 ? def[2] : null
        if (!term || seen.has(term.toLowerCase())) continue
        seen.add(term.toLowerCase())
        const plural = def && /^are$/i.test(def[3])
        const article = def?.[1]?.toLowerCase() ?? ''
        cards.push({
          id: num * 1000 + cards.length, tier: 1, section: si,
          question: `What ${plural ? 'are' : 'is'} ${article}${/^[A-Z]{2,}|^[A-Z][a-z]+[A-Z]/.test(term) ? term : term.toLowerCase()}?`,
          answer: colon ? cap(colon[2]) : cap(sen),
          hint: `It’s in “${s.title}”.`,
        })
        n++
      }
    }
    const body = s.paragraphs.filter((p) => words(p) > 6).join(' ')
    if (words(body) > 25) {
      cards.push({
        id: num * 1000 + cards.length, tier: 3, section: si,
        question: `Explain “${s.title}” in your own words.`,
        answer: sentences(body).slice(0, 3).join(' '),
        hint: 'Start with the main idea, then one example.',
      })
    }
  })
  return cards.slice(0, 200)
}

export function build(m: Pick<Material, 'num' | 'title'>, x: Extracted): Pick<Material, 'sections' | 'slides' | 'cards' | 'image'> {
  const sections = toSections(m.title, x.blocks)
  return { sections, slides: x.slides, cards: makeCards(m.num, sections), image: x.image }
}

// ---------- shapes the study modes already use ----------

export function toNote(m: Material): Note {
  const byPart = (i: number): StudyCard[] => m.cards.filter((c) => c.section === i)
    .map((c) => ({ id: c.id, tier: c.tier, question: c.question, answer: c.answer, hint: c.hint, intervals: { again: '1d', hard: '2d', good: '3d', easy: '7d' } }))
  return { id: m.num, topic: m.topic, title: m.title, subChapters: m.sections.map((s, i) => ({ id: m.num * 100 + i, title: s.title, paragraphs: s.paragraphs, cards: byPart(i) })) }
}

export function toReview(ms: Material[]): ReviewCard[] {
  return ms.filter((m) => m.status === 'ready').flatMap((m) => m.cards.map((c) => ({
    id: c.id, topic: m.topic === MY_NOTES ? m.title : m.topic, tier: c.tier, question: c.question, answer: c.answer,
    intervals: { again: '<1 day', hard: '1 day', good: '3 days', easy: '7 days' },
  })))
}

export const MY_NOTES = 'My notes'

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

/** Switches the library to an account's materials (or the guest library). */
export async function setLibraryOwner(id: string) {
  owner = id
  try {
    const xs = (await tx<Material[]>('readonly', (s) => s.getAll())) ?? []
    if (owner !== id) return
    items = xs.filter((m) => m.owner === id).sort((a, b) => a.addedAt.localeCompare(b.addedAt))
    // A file still being read when the page closed can't finish now.
    items = items.map((m) => (m.status === 'reading' ? { ...m, status: 'failed', error: 'Reading stopped when the page closed. Remove it and add it again.' } : m))
  } catch { items = [] }
  emit()
}

export function useLibrary(): Material[] {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l) }, () => items)
}
export const libraryNow = () => items

async function persist(m: Material) {
  try { await tx('readwrite', (s) => s.put(m)) } catch { patch(m.id, { status: 'failed', error: 'This browser’s storage is full, so the note could not be saved.' }) }
}
function patch(id: string, p: Partial<Material>) {
  items = items.map((m) => (m.id === id ? { ...m, ...p } : m))
  emit()
  return items.find((m) => m.id === id)
}

export async function removeMaterial(id: string) {
  items = items.filter((m) => m.id !== id)
  emit()
  try { await tx('readwrite', (s) => s.delete(id)) } catch { /* already gone */ }
}

/** Deletes every material of an account (when the account is deleted). */
export async function clearLibrary(id: string) {
  try {
    const xs = (await tx<Material[]>('readonly', (s) => s.getAll())) ?? []
    await tx('readwrite', (s) => { xs.filter((m) => m.owner === id).forEach((m) => s.delete(m.id)) })
  } catch { /* nothing stored */ }
  if (owner === id) { items = []; emit() }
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
    status: 'reading', step: 'Opening the file', sections: [], slides: [], cards: [],
  }
  items = [...items, m]
  emit()
  if (!kind) return fail(m.id, 'DearIvy can’t read this kind of file yet. Try PDF, Word (.docx), PowerPoint (.pptx), a picture or a text file.')
  try {
    let blob: Blob, k: FileKind = kind
    if (opts.load instanceof Blob) blob = opts.load
    else { patch(m.id, { step: 'Downloading' }); const r = await opts.load(); blob = r.blob; k = r.kind ?? kind }
    const x = await extract(blob, k, (step) => patch(m.id, { step }))
    const done = patch(m.id, { ...build(m, x), kind: k, size: blob.size || m.size, status: 'ready', step: undefined })!
    await persist(done)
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
  const m = patch(id, { title })
  if (m) void persist(m)
}

export function editCard(id: string, cardId: number, question: string) {
  const m = items.find((x) => x.id === id)
  if (!m) return
  const next = patch(id, { cards: m.cards.map((c) => (c.id === cardId ? { ...c, question } : c)) })
  if (next) void persist(next)
}

export function dropCard(id: string, cardId: number) {
  const m = items.find((x) => x.id === id)
  if (!m) return
  const next = patch(id, { cards: m.cards.filter((c) => c.id !== cardId) })
  if (next) void persist(next)
}

/** Adds the files a student picked or dropped. Returns a warning for files that are too big, or null. */
export function uploadFiles(files: FileList | File[]): string | null {
  const xs = [...files]
  const big = xs.filter((f) => f.size > MAX_BYTES)
  xs.filter((f) => f.size <= MAX_BYTES).forEach((f) => void addMaterial({ name: f.name, size: f.size, mime: f.type, source: 'upload', load: f }))
  return big.length ? `${big.map((f) => f.name).join(', ')} ${big.length > 1 ? 'are' : 'is'} over 40 MB. Try splitting ${big.length > 1 ? 'them' : 'it'} into smaller files.` : null
}
