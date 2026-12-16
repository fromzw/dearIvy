import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Close, Pen } from '../components/Icons'
import { SlideDiagram } from '../components/SlideDiagram'
import { MermaidView } from '../components/MermaidView'
import { meRequest } from '../data/authApi'
import { libraryNow, type Material } from '../data/library'
import type { SlideText } from '../lib/extract'
import { definitionScore, diagramFromSlide, fromTable, sentencesOf, slideMaterial, slideSentences, splitCover, summarizeSlide, tableRows, tidySlides, asNotes, type CoverPart, type SlideSummary } from '../lib/slideText'

interface Explanation { text: string; source: string; quote?: string; at?: number }
interface Popup { term: string; x: number; y: number; info: Explanation | null }

const read = <T,>(key: string, empty: T): T => { try { return (JSON.parse(localStorage.getItem(key) ?? 'null') as T) ?? empty } catch { return empty } }
const write = (key: string, v: unknown) => { try { localStorage.setItem(key, JSON.stringify(v)) } catch { /* storage full: kept for this visit */ } }

// Saved explanations (TERM_HIGHLIGHT), per deck, kept on this device so a highlighted term opens again at once.
const TERMS = 'dearivy.terms.v1'
type Saved = Record<string, Record<string, Explanation>>
const loadSaved = (): Saved => read<Saved>(TERMS, {})
function saveTerm(deck: string, term: string, e: Explanation) {
  const all = loadSaved()
  all[deck] = { ...all[deck], [term.toLowerCase()]: e }
  write(TERMS, all)
}
// Slide explanations, per deck and slide, and the slide each deck was left on.
// v2 and v3: slides are counted after the cover now.
const SUMMARIES = 'dearivy.slideExplain.v2'
type Summaries = Record<string, Record<number, SlideSummary>>
const PLACE = 'dearivy.lecture.place.v2'
const PANEL = 'dearivy.lecture.panel'
// v2: diagrams are now built from Ivy's description of them, so older ones (which could fail to draw) are asked for again.
const DIAGRAMS = 'dearivy.slideDrawing.v3'
interface Drawing { title: string; caption: string; mermaid: string }
type Diagrams = Record<string, Record<number, Drawing>>

const NOT_FOUND = 'No matching source'

export interface Deck { parts?: boolean; id: string; course: string; title: string; total: number; start: number; slides: (SlideText & { kicker: string; cover?: CoverPart[]; questions?: string[]; tidied?: boolean })[] }
/**
 * A note's slides, or, for notes without any (Word files, notes-style PDFs, text, files read before their
 * slides were kept), one page per part of the note, so every upload can be opened in Lecture mode.
 * Decks of three or more open on a cover, which also holds the title page, author details and reading
 * instructions, so the slides start with the first one that teaches.
 */
export const deckFrom = (m: Material): Deck => {
  const all: Deck['slides'] = tidySlides(m.slides.length
    ? m.slides.map((s) => ({ ...s, kicker: m.title }))
    : m.sections.map((s) => ({
      kicker: m.title, title: s.title, bullets: s.paragraphs.filter(Boolean),
      image: s.blocks?.find((b) => b.image)?.image,
    })).filter((s) => s.bullets.length || s.image))
  const parts = m.slides.length ? {} : { parts: true }
  if (all.length < 3) return { id: m.id, course: m.topic, title: m.title, total: all.length, start: 1, slides: all, ...parts }
  const { about, slides } = splitCover(all, m.title)
  return { id: m.id, course: m.topic, title: m.title, total: slides.length, start: 0, slides: [{ kicker: m.topic, title: m.title, bullets: [], cover: about }, ...slides], ...parts }
}

// Set when the site's AI allowance for the day is spent: Ivy isn't asked again until the page is reloaded.
let ivyDown = ''
/** Asks Ivy (POST /api/me/explain). Null when she can't be asked (offline, logged out). */
async function askIvy(payload: Record<string, unknown>): Promise<Response | null> {
  if (ivyDown) return new Response(JSON.stringify({ error: ivyDown, code: 'ai_quota' }), { status: 429 })
  const r = await meRequest('/explain', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
  if (r?.status === 429) {
    const out = (await r.clone().json().catch(() => null)) as { error?: string; code?: string } | null
    if (out?.code === 'ai_quota') ivyDown = out.error ?? 'Ivy has used up today’s AI allowance.'
  }
  return r
}

/** This slide, then the slides around it, as text, up to `max` characters. */
function around(deck: Deck, here: number, max: number, skipHere = false): string {
  const order = [here, ...deck.slides.map((_, i) => i).filter((i) => i !== here).sort((a, b) => Math.abs(a - here) - Math.abs(b - here))]
  let out = ''
  for (const i of skipHere ? order.slice(1) : order) {
    const t = slideMaterial(deck.slides[i])
    if (out.length + t.length > max) break
    out += `${t}\n\n`
  }
  return out.trim()
}

/**
 * An explanation written by the explainer on DearIvy's server (functions/lib/cards.ts) from this slide and
 * the rest of the deck, checked against them. null when the server can't be asked (offline, logged out, not set up).
 */
async function explainWithServer(term: string, deck: Deck, here: number): Promise<Explanation | null> {
  const t = term.toLowerCase()
  const sentence = slideSentences(deck.slides[here]).find((x) => x.text.toLowerCase().includes(t))?.text ?? ''
  let r: Response | null
  try {
    r = await askIvy({ term, sentence, title: deck.slides[here]?.title, material: around(deck, here, 11_500) })
  } catch { return null }
  if (!r || !r.ok) return null
  const out = (await r.json().catch(() => null)) as { found?: boolean; text?: string; quote?: string } | null
  if (!out) return null
  if (!out.found || !out.text) return { text: '', source: NOT_FOUND }
  const q = (out.quote ?? '').toLowerCase().slice(0, 60)
  const at = deck.slides.findIndex((x) => slideMaterial(x).toLowerCase().includes(q))
  return { text: out.text, quote: out.quote, source: `${deck.title}${at >= 0 ? `, slide ${deck.start + at}` : ''}`, ...(at >= 0 ? { at } : {}) }
}

/**
 * The device's own explanation: the sentence that best defines the term in this deck (its points, tables and
 * speaker notes) or any other note, preferring slides near this one. A term that names a table row is read
 * back with its column headers.
 */
function explainHere(term: string, deck: Deck, here: number): Explanation {
  const t = term.toLowerCase()
  const near = [here, ...deck.slides.map((_, i) => i).filter((i) => i !== here).sort((a, b) => Math.abs(a - here) - Math.abs(b - here))]
  for (const i of near) {
    const row = fromTable(term, deck.slides[i])
    if (row) return { text: row, source: `${deck.title}, slide ${deck.start + i} (table)`, at: i }
  }
  const pool: { text: string; source: string; v: number; at?: number }[] = []
  deck.slides.forEach((s, i) => slideSentences(s).forEach((x) => {
    let v = definitionScore(term, x.text)
    if (!v) return
    if (i === here && x.where === 'slide') v -= 0.5 // the slide they're on already says it
    if (x.where === 'notes') v += 0.3 // the lecturer's own words, which aren't on the slide
    v -= Math.min(1, Math.abs(i - here) * 0.1)
    pool.push({ text: x.text, v, at: i, source: `${deck.title}, slide ${deck.start + i}${x.where === 'notes' ? ' (lecturer’s notes)' : ''}` })
  }))
  for (const m of libraryNow()) {
    if (m.id === deck.id || m.status !== 'ready') continue
    m.sections.forEach((s) => s.paragraphs.forEach((p) => sentencesOf(p).forEach((x) => {
      const v = definitionScore(term, x)
      if (v) pool.push({ text: x, source: `${m.title} · ${s.title}`, v: v - 1 })
    })))
  }
  const best = pool.filter((x) => x.text.toLowerCase().includes(t) && x.text.length > term.length + 25).sort((a, b) => b.v - a.v)[0]
  return best ? { text: best.text, source: best.source, ...(best.at !== undefined ? { at: best.at } : {}) }
    : { text: `“${term}” isn’t explained in your slides or notes yet, so Ivy can’t explain it from your own material. Try a nearby phrase.`, source: NOT_FOUND }
}

/** The explainer's summary of a whole slide, or null when it can't be asked or the slide has too little text. */
async function summaryFromServer(deck: Deck, here: number): Promise<SlideSummary | null> {
  try {
    const r = await askIvy({ slide: true, material: slideMaterial(deck.slides[here]), context: around(deck, here, 5_500, true) })
    if (!r || !r.ok) return null
    const out = (await r.json().catch(() => null)) as { found?: boolean; summary?: string; points?: { point: string; quote: string }[] } | null
    return out?.found && out.summary ? { summary: out.summary, points: out.points ?? [], source: 'server' } : null
  } catch { return null }
}

type NoDrawing = { why: 'offline' | 'none' | 'failed'; message?: string }
/** Ivy's own diagram of a slide, designed to explain it rather than copy it, or why there isn't one. */
async function drawingFromServer(deck: Deck, here: number, again = false): Promise<Drawing | NoDrawing> {
  try {
    const r = await askIvy({ diagram: true, again, material: slideMaterial(deck.slides[here]), context: around(deck, here, 3_800, true) })
    if (!r) return { why: 'offline' }
    const out = (await r.json().catch(() => null)) as ({ found?: boolean; error?: string } & Partial<Drawing>) | null
    if (!r.ok) return { why: 'failed', message: out?.error }
    return out?.found && out.mermaid ? { title: out.title ?? 'Ivy’s diagram', caption: out.caption ?? '', mermaid: out.mermaid } : { why: 'none' }
  } catch { return { why: 'offline' } }
}

// Ivy's tidy reading of a page of notes whose text came out of a PDF jumbled, per deck and page.
const READS = 'dearivy.readPart.v1'
interface Tidied { title: string; bullets: string[]; depth?: number[]; tables?: string[][][]; questions?: string[] }
type Reads = Record<string, Record<number, Tidied | null>>

/** A page of notes rewritten by Ivy as a clean slide, in the notes' own words. Null if it can't be, undefined if Ivy can't be asked. */
async function tidyFromServer(s: SlideText): Promise<Tidied | null | undefined> {
  try {
    const r = await askIvy({ tidy: true, material: [s.title, ...s.bullets, ...tableRows(s)].join('\n').slice(0, 6_000) })
    if (!r || !r.ok) return undefined
    const out = (await r.json().catch(() => null)) as ({ found?: boolean } & Partial<Tidied>) | null
    if (!out?.found || !out.bullets) return null
    return { title: out.title ?? '', bullets: out.bullets, depth: out.depth, tables: out.tables, questions: out.questions }
  } catch { return undefined }
}

// Ivy's cover for each deck, kept on this device.
const COVERS = 'dearivy.cover.v1'
interface CoverInfo { subtitle: string; overview: string; topics: string[]; image?: string }

/** Makes the cover picture small enough to keep on the device (about 30 KB). */
function shrink(src: string): Promise<string> {
  return new Promise((done) => {
    const img = new Image()
    img.onload = () => {
      const w = Math.min(960, img.width), h = Math.round(img.height * (w / img.width))
      const c = document.createElement('canvas')
      c.width = w; c.height = h
      c.getContext('2d')?.drawImage(img, 0, 0, w, h)
      try { done(c.toDataURL('image/jpeg', 0.72)) } catch { done(src) }
    }
    img.onerror = () => done('')
    img.src = src
  })
}

/** Ivy's cover for a deck: a subtitle, an overview, the main topics and a picture. Null when Ivy can't be asked. */
async function coverFromServer(deck: Deck): Promise<CoverInfo | null> {
  let material = ''
  for (const s of deck.slides) {
    if (s.cover) continue
    const line = `- ${s.title}${s.bullets[0] ? `: ${s.bullets[0]}` : ''}\n`
    if (material.length + line.length > 6_000) break
    material += line
  }
  try {
    const r = await askIvy({ cover: true, title: deck.title, material })
    if (!r || !r.ok) return null
    const out = (await r.json().catch(() => null)) as ({ found?: boolean } & Partial<CoverInfo>) | null
    if (!out?.found || !out.overview) return null
    const image = out.image ? await shrink(out.image) : ''
    return { subtitle: out.subtitle ?? '', overview: out.overview, topics: out.topics ?? [], ...(image ? { image } : {}) }
  } catch { return null }
}

/**
 * The first page of a deck: what the notes are about and what's in them, with Ivy's picture for the subject,
 * and, folded away, the title page, author details and reading instructions taken off the slides.
 */
function Cover({ deck, about, onStart, onGo }: { deck: Deck; about: CoverPart[]; onStart: () => void; onGo: (i: number) => void }) {
  const [info, setInfo] = useState<CoverInfo | null>(() => read<Record<string, CoverInfo>>(COVERS, {})[deck.id] ?? null)
  const [busy, setBusy] = useState(false)
  const asked = useRef('')
  useEffect(() => {
    const saved = read<Record<string, CoverInfo>>(COVERS, {})[deck.id] ?? null
    setInfo(saved)
    if (saved || asked.current === deck.id) return
    asked.current = deck.id
    const id = deck.id
    setBusy(true)
    void coverFromServer(deck).then((c) => {
      setBusy(false)
      if (!c) return
      const all = read<Record<string, CoverInfo>>(COVERS, {})
      all[id] = c
      write(COVERS, all)
      if (asked.current === id) setInfo(c)
    })
  }, [deck])
  // Without Ivy, the slide titles are the contents.
  const contents = deck.slides.map((x, i) => ({ t: x.title, i })).filter((x, k, a) => !deck.slides[x.i].cover && a.findIndex((y) => y.t === x.t) === k)
  return (
    <div className="cover">
      <div className={`cover-art${info?.image ? ' has-image' : ''}`} style={info?.image ? { backgroundImage: `url(${info.image})` } : undefined}>
        {busy && !info && <span className="cover-wait"><span className="typing" aria-hidden="true"><i /><i /><i /></span> Ivy is making a cover…</span>}
      </div>
      <p className="slide-kicker">{deck.course || 'Your notes'} · {deck.total} {deck.parts ? 'parts' : 'slides'}</p>
      <h2 className="display cover-title">{deck.title}</h2>
      {info?.subtitle && <p className="cover-sub">{info.subtitle}</p>}
      {info?.overview && <p className="cover-overview">{info.overview}</p>}
      <h5 className="cover-h">What’s inside</h5>
      {info?.topics.length ? (
        <ol className="cover-topics">{info.topics.map((t, i) => <li key={i}>{t}</li>)}</ol>
      ) : (
        <ol className="cover-topics contents">
          {contents.slice(0, 8).map((x) => <li key={x.i}><button className="link-btn" onClick={() => onGo(x.i)}>{x.t}</button></li>)}
          {contents.length > 8 && <li className="more">and {contents.length - 8} more</li>}
        </ol>
      )}
      <button className="chip-btn accent cover-start" onClick={onStart}>Start reading ›</button>
      {about.length > 0 && (
        <details className="cover-about">
          <summary>About these notes · title page, authors and how to read them</summary>
          {about.map((a, i) => (
            <section key={i}>
              <h6>{a.title}</h6>
              {a.lines.map((l, k) => <p key={k}>{l}</p>)}
            </section>
          ))}
        </details>
      )}
      {info && <small className="study-src">Cover by Ivy, from your slides. The picture is made up to fit the subject.</small>}
    </div>
  )
}

// Ivy's study notes for each slide, written out from its points, per deck and slide.
const NOTES = 'dearivy.slideNotes.v1'
const VIEW = 'dearivy.lecture.view'
type SlideNotes = Record<string, Record<number, string[]>>

/** A slide's points written out by Ivy as study notes, filling in what they leave out. Null when she can't be asked. */
async function notesFromServer(deck: Deck, here: number): Promise<string[] | null | { error: string }> {
  try {
    const r = await askIvy({ notes: true, material: slideMaterial(deck.slides[here]), context: around(deck, here, 2_800, true) })
    if (!r) return null
    const out = (await r.json().catch(() => null)) as { found?: boolean; paragraphs?: string[]; error?: string } | null
    if (!r.ok) return { error: out?.error ?? 'Ivy couldn’t write notes just now.' }
    return out?.found && out.paragraphs?.length ? out.paragraphs : { error: 'Ivy didn’t find enough on this slide to write notes from.' }
  } catch { return null }
}

/** Wrap each saved term in a dotted underline that reopens its explanation (FR27). */
function withTerms(text: string, saved: string[], open: (term: string, el: HTMLElement) => void): ReactNode {
  if (!saved.length) return text
  const re = new RegExp(`(${saved.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi')
  return text.split(re).map((part, i) =>
    i % 2 === 1
      ? <button key={i} className="term" onClick={(e) => open(part, e.currentTarget)}>{part}</button>
      : <Fragment key={i}>{part}</Fragment>,
  )
}

/**
 * The list of notes to open, as a menu that stays inside the page: long names are cut short, the list
 * scrolls, notes are grouped by subject, and it can be searched once there are many.
 */
function DeckPicker({ deck, decks, onDeck }: { deck: Deck; decks: Deck[]; onDeck: (id: string) => void }) {
  const [open, setOpen] = useState(false)
  const [find, setFind] = useState('')
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false) } }
    document.addEventListener('pointerdown', away)
    window.addEventListener('keydown', esc, true)
    return () => { document.removeEventListener('pointerdown', away); window.removeEventListener('keydown', esc, true) }
  }, [open])
  const f = find.trim().toLowerCase()
  const shown = decks.filter((d) => !f || `${d.course} ${d.title}`.toLowerCase().includes(f))
  const groups = [...new Set(shown.map((d) => d.course || 'Other notes'))].sort((a, b) => a.localeCompare(b))
  return (
    <div className="deck-menu" ref={box}>
      <button className="deck-pick" aria-haspopup="listbox" aria-expanded={open} onClick={() => { setFind(''); setOpen((o) => !o) }} title={deck.title}>
        {deck.course && <small>{deck.course}</small>}
        <span>{deck.title}</span>
        <i aria-hidden="true">▾</i>
      </button>
      {open && (
        <div className="deck-pop" role="listbox" aria-label="Your notes">
          {decks.length > 6 && <input autoFocus type="search" placeholder="Search your notes…" value={find} onChange={(e) => setFind(e.target.value)} aria-label="Search your notes" />}
          <div className="deck-list">
            {groups.map((g) => (
              <div key={g}>
                <p className="deck-group">{g}</p>
                {shown.filter((d) => (d.course || 'Other notes') === g).map((d) => (
                  <button key={d.id} role="option" aria-selected={d.id === deck.id} className={d.id === deck.id ? 'on' : ''}
                    onClick={() => { onDeck(d.id); setOpen(false) }} title={d.title}>
                    <span>{d.title}</span>
                    <small>{d.total} {d.parts ? (d.total === 1 ? 'part' : 'parts') : (d.total === 1 ? 'slide' : 'slides')}</small>
                  </button>
                ))}
              </div>
            ))}
            {!shown.length && <p className="deck-group">Nothing called “{find.trim()}”.</p>}
          </div>
        </div>
      )}
    </div>
  )
}

const searchText = (s: SlideText) => slideMaterial(s).toLowerCase()
type Tab = 'explain' | 'diagram' | 'terms'

/**
 * Lecture mode (Figure 4.3): the light mode. The slide sits on the left and a study panel beside it explains
 * the slide in words and as a diagram, and keeps every highlighted word as a glossary. Highlight a word on the
 * slide to have it explained from the student's own material. A strip of slides below finds any slide by its words.
 */
export function LectureMode({ slide, setSlide, deck: base, decks, onDeck }: { slide: number; setSlide: (i: number) => void; deck: Deck; decks: Deck[]; onDeck: (id: string) => void }) {
  const at = Math.max(0, Math.min(slide, base.slides.length - 1))
  // Pages whose text came out of a PDF jumbled (notes split into parts, and slide PDFs) are read by Ivy and
  // shown as she tidied them, in the notes' own words; "Original text" shows them as they were read.
  const [reads, setReads] = useState<Reads>(() => read<Reads>(READS, {}))
  const [raw, setRaw] = useState(false)
  const messy = (i: number) => Boolean((base.parts || base.slides[i]?.page) && !base.slides[i]?.cover)
  const deck = useMemo<Deck>(() => {
    const mine = reads[base.id]
    if (!mine || raw) return base
    return { ...base, slides: base.slides.map((x, i) => {
      const t = mine[i]
      return t ? { ...x, title: t.title || x.title, bullets: t.bullets, depth: t.depth, tables: t.tables ?? (t.bullets.length ? undefined : x.tables), questions: t.questions, tidied: true } : x
    }) }
  }, [base, reads, raw])
  const tidyAsked = useRef(new Set<string>())
  const [tidying, setTidying] = useState('')
  useEffect(() => {
    const k = `${base.id}:${at}`
    if (!messy(at) || reads[base.id]?.[at] !== undefined || tidyAsked.current.has(k)) return
    const wait = window.setTimeout(() => {
      tidyAsked.current.add(k)
      setTidying(k)
      const id = base.id, here = at
      void tidyFromServer(base.slides[here]).then((t) => {
        setTidying((x) => (x === k ? '' : x))
        if (t === undefined) return // Ivy couldn't be asked: the page stays as it was read
        const all = read<Reads>(READS, {})
        all[id] = { ...all[id], [here]: t }
        write(READS, all)
        setReads(all)
      })
    }, 400)
    return () => clearTimeout(wait)
  }, [base, at, reads]) // eslint-disable-line react-hooks/exhaustive-deps
  const waitingForTidy = tidying === `${base.id}:${at}`
  // Points as on the slide, or written out as notes (on the device, or by Ivy when asked).
  const [view, setView] = useState<'points' | 'notes'>(() => (localStorage.getItem(VIEW) === 'points' ? 'points' : 'notes'))
  useEffect(() => { localStorage.setItem(VIEW, view) }, [view])
  const [ivyNotes, setIvyNotes] = useState<SlideNotes>(() => read<SlideNotes>(NOTES, {}))
  const [notesBusy, setNotesBusy] = useState('')
  const [notesError, setNotesError] = useState<Record<string, string>>({})
  const [savedAll, setSavedAll] = useState<Saved>(loadSaved)
  const known = savedAll[deck.id] ?? {}
  const saved = Object.keys(known)
  const [popup, setPopup] = useState<Popup | null>(null)
  const [tab, setTab] = useState<Tab | null>(() => { const v = localStorage.getItem(PANEL); return v === null ? (window.innerWidth > 1000 ? 'explain' : null) : (v as Tab) || null })
  const [query, setQuery] = useState('')
  const [summaries, setSummaries] = useState<Summaries>(() => read<Summaries>(SUMMARIES, {}))
  const [diagrams, setDiagrams] = useState<Diagrams>(() => read<Diagrams>(DIAGRAMS, {}))
  const [loading, setLoading] = useState<Tab | null>(null)
  const card = useRef<HTMLDivElement>(null)
  const strip = useRef<HTMLOListElement>(null)
  const s = deck.slides[at]
  const summary = summaries[deck.id]?.[at]
  const local = useMemo(() => diagramFromSlide(s), [s])
  const drawn = diagrams[deck.id]?.[at]
  const [zoom, setZoom] = useState(false)
  const [broken, setBroken] = useState('') // a drawing Mermaid couldn't draw, so the slide outline shows instead
  const drawing = drawn && drawn.mermaid !== broken ? drawn : null

  useEffect(() => { if (tab) localStorage.setItem(PANEL, tab); else localStorage.setItem(PANEL, '') }, [tab])
  const writeNotes = () => {
    const k = `${deck.id}:${at}`, id = deck.id, here = at
    setNotesBusy(k)
    void notesFromServer(deck, here).then((n) => {
      setNotesBusy((x) => (x === k ? '' : x))
      if (!n) { setNotesError((e) => ({ ...e, [k]: 'Log in and go online so Ivy can write notes.' })); return }
      if ('error' in n) { setNotesError((e) => ({ ...e, [k]: n.error })); return }
      const all = read<SlideNotes>(NOTES, {})
      all[id] = { ...all[id], [here]: n }
      write(NOTES, all)
      setIvyNotes(all)
    })
  }
  const written = ivyNotes[deck.id]?.[at]
  const noteBlocks = useMemo(() => asNotes(s), [s])

  // Each deck opens on the slide it was left on.
  const restored = useRef('')
  useEffect(() => {
    if (restored.current === deck.id) return
    restored.current = deck.id
    const back = read<Record<string, number>>(PLACE, {})[deck.id]
    if (back !== undefined && back !== at && back < deck.slides.length) setSlide(back)
  }, [deck.id]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (restored.current !== deck.id) return
    write(PLACE, { ...read<Record<string, number>>(PLACE, {}), [deck.id]: at })
  }, [deck.id, at])
  useEffect(() => { if (slide !== at) setSlide(at) }, [slide, at, setSlide])
  // Keep the current slide in view in the strip.
  useEffect(() => { strip.current?.querySelector('.on')?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' }) }, [at, deck.id])

  const place = (rect: DOMRect) => {
    const el = card.current!
    const box = el.getBoundingClientRect()
    const w = Math.min(360, box.width - 32)
    const x = Math.min(Math.max(rect.left - box.left, 16), box.width - w - 16)
    return { x, y: rect.bottom - box.top + el.scrollTop + 10 }
  }

  const open = (term: string, el: HTMLElement) => setPopup({ term, ...place(el.getBoundingClientRect()), info: known[term.toLowerCase()] ?? explainHere(term, deck, at) })

  const explain = (text: string, rect: DOMRect) => {
    const before = known[text.toLowerCase()]
    setPopup({ term: text, ...place(rect), info: before ?? null })
    if (before) return
    const deckId = deck.id, here = at
    void (async () => {
      const fromServer = await explainWithServer(text, deck, here)
      // If the explainer can't be reached or the slides don't cover the term, look through all the student's notes here.
      const info = fromServer && fromServer.source !== NOT_FOUND ? fromServer : explainHere(text, deck, here)
      if (info.source !== NOT_FOUND) { saveTerm(deckId, text, info); setSavedAll(loadSaved()) }
      setPopup((p) => (p && p.term === text ? { ...p, info } : p))
    })()
  }

  const onSelect = () => {
    const sel = window.getSelection()
    const text = sel?.toString().trim().replace(/\s+/g, ' ').replace(/^[“"'(]+|[”"'),.;:]+$/g, '')
    if (!sel || !sel.rangeCount || !text || text.length > 100 || !card.current?.contains(sel.anchorNode)) return
    if ((sel.anchorNode?.parentElement as HTMLElement | null)?.closest('.explain')) return
    const rect = sel.getRangeAt(0).getBoundingClientRect()
    sel.removeAllRanges()
    explain(text, rect)
  }

  // Phones and tablets select by long-press and dragging handles, with no mouseup: explain once the selection settles.
  const touched = useRef(false)
  useEffect(() => {
    let wait = 0
    const onTouch = () => { touched.current = true }
    const onChange = () => {
      if (!touched.current) return
      clearTimeout(wait)
      wait = window.setTimeout(onSelect, 900)
    }
    window.addEventListener('touchstart', onTouch, { passive: true })
    document.addEventListener('selectionchange', onChange)
    return () => { clearTimeout(wait); window.removeEventListener('touchstart', onTouch); document.removeEventListener('selectionchange', onChange) }
  })

  // The study panel explains the slide that is open, once it has been open a moment (so flicking through
  // slides doesn't ask about every one). The explainer's answers are saved per slide; the ones worked out
  // on the device aren't, so the explainer can be asked again next time.
  useEffect(() => {
    if (tab !== 'explain' || summary || deck.slides[at]?.cover || waitingForTidy) return
    let gone = false
    const deckId = deck.id, here = at, slideNow = deck.slides[at]
    setLoading('explain')
    const wait = window.setTimeout(async () => {
      const info = (await summaryFromServer(deck, here)) ?? summarizeSlide(slideNow)
      const all = read<Summaries>(SUMMARIES, {})
      if (info.source === 'server') { all[deckId] = { ...all[deckId], [here]: info }; write(SUMMARIES, all) }
      if (!gone) { setSummaries({ ...all, [deckId]: { ...all[deckId], [here]: info } }); setLoading(null) }
    }, 900)
    return () => { gone = true; clearTimeout(wait); setLoading(null) }
  }, [tab, summary, deck, at, waitingForTidy])
  const asked = useRef(new Set<string>())
  const [noDraw, setNoDraw] = useState<Record<string, NoDrawing>>({})
  const why = noDraw[`${deck.id}:${at}`]
  const draw = (again: boolean) => {
    const deckId = deck.id, here = at
    asked.current.add(`${deckId}:${here}`)
    setLoading('diagram')
    setNoDraw((m) => { const n = { ...m }; delete n[`${deckId}:${here}`]; return n })
    void drawingFromServer(deck, here, again).then((d) => {
      if ('mermaid' in d) { const all = read<Diagrams>(DIAGRAMS, {}); all[deckId] = { ...all[deckId], [here]: d }; write(DIAGRAMS, all); setDiagrams(all) }
      else setNoDraw((m) => ({ ...m, [`${deckId}:${here}`]: d }))
      setLoading((l) => (l === 'diagram' ? null : l))
    })
  }
  // A drawing that can't be drawn is asked for once more, then the slide's own outline shows.
  const retried = useRef(new Set<string>())
  const failed = (code: string) => {
    setBroken(code)
    const k = `${deck.id}:${at}`
    if (!retried.current.has(k)) { retried.current.add(k); draw(true) }
  }
  useEffect(() => {
    if (tab !== 'diagram' || drawn || deck.slides[at]?.cover || waitingForTidy || asked.current.has(`${deck.id}:${at}`)) return
    const wait = window.setTimeout(() => draw(false), 900)
    return () => clearTimeout(wait)
  }, [tab, drawn, deck, at]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { setPopup(null); card.current?.scrollTo({ top: 0 }) }, [at, deck.id])
  useEffect(() => setQuery(''), [deck.id])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement | null)?.closest('input, textarea, select')) return
      if (e.key === 'Escape') { setPopup(null); setZoom(false) }
      if ((e.key === 'ArrowRight' || e.key === 'PageDown') && at < deck.slides.length - 1) setSlide(at + 1)
      if ((e.key === 'ArrowLeft' || e.key === 'PageUp') && at > 0) setSlide(at - 1)
      if (e.key === 'Home') setSlide(0)
      if (e.key === 'End') setSlide(deck.slides.length - 1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [at, deck.slides.length, setSlide])

  const q = query.trim().toLowerCase()
  const found = useMemo(() => deck.slides.map((x, i) => ({ x, i })).filter(({ x }) => !q || searchText(x).includes(q)), [deck, q])
  const terms = Object.entries(known).sort((a, b) => a[0].localeCompare(b[0]))

  const info = popup?.info ?? null
  const hl = (t: string) => withTerms(t, saved, open)
  const unit = deck.parts ? 'Part' : 'Slide'
  return (
    <div className={`lecture lec2${tab ? ' with-panel' : ''}`}>
      <div className="lecture-head">
        <div className="lecture-head-l">
          {decks.length > 1 ? <DeckPicker deck={deck} decks={decks} onDeck={onDeck} />
            : <span className="deck-name">{deck.title}</span>}
          <span className="lecture-count">{s.cover ? 'Cover' : `${unit} ${deck.start + at} of ${deck.total}`}</span>
        </div>
        <div className="lecture-head-r">
          <span className="lecture-tip"><Pen size={14} /> Highlight any word to explain it</span>
          {!tab && <button className="chip-btn accent" onClick={() => setTab('explain')}>Study panel</button>}
        </div>
      </div>

      <div className="lecture-body">
        {s.cover ? (
          <div className="slide is-cover" ref={card}>
            <Cover deck={deck} about={s.cover} onStart={() => setSlide(1)} onGo={setSlide} />
          </div>
        ) : (
        <div className={`slide${s.page ? ' is-page' : ''}`} ref={card} onMouseUp={onSelect}>
          <p className="slide-kicker">{s.kicker} · {unit} {deck.start + at}</p>
          {s.page ? (
            // A slide-style PDF or a scan: the slide itself first, then its text to highlight.
            <>
              {s.image && <img className="slide-image whole" src={s.image} alt={`${unit} ${deck.start + at}`} />}
              <p className="slide-textlabel">Text on this slide · highlight any of it</p>
              <h3 className="slide-subtitle">{hl(s.title)}</h3>
            </>
          ) : (
            <>
              <h2 className="display slide-title">{hl(s.title)}</h2>
              {s.image && <img className="slide-image" src={s.image} alt="" />}
            </>
          )}
          {messy(at) && !s.tidied && !raw && !waitingForTidy && ivyDown && <p className="tidy-bar">{ivyDown} Until then the page shows as it was read.</p>}
          {messy(at) && (s.tidied || raw || waitingForTidy) && (
            <p className="tidy-bar">
              {waitingForTidy ? <><span className="typing" aria-hidden="true"><i /><i /><i /></span> Ivy is tidying this page…</>
                : s.tidied ? <>Tidied by Ivy: only what you need to learn, in your notes’ own words. <button className="link-btn" onClick={() => setRaw(true)}>Show original text</button></>
                : <>This is the text as it was read. <button className="link-btn" onClick={() => setRaw(false)}>Show Ivy’s tidy version</button></>}
            </p>
          )}
          {s.bullets.length > 0 && (
            <div className="view-switch" role="tablist" aria-label="Show as">
              <button role="tab" aria-selected={view === 'points'} className={view === 'points' ? 'on' : ''} onClick={() => setView('points')}>Points</button>
              <button role="tab" aria-selected={view === 'notes'} className={view === 'notes' ? 'on' : ''} onClick={() => setView('notes')}>Notes</button>
            </div>
          )}
          {s.bullets.length > 0 && view === 'notes' && (
            <div className="slide-prose">
              {written ? written.map((p, i) => <p key={i}>{hl(p)}</p>)
                : noteBlocks.map((b, i) => (b.kind === 'formula' ? <p key={i} className="formula">{hl(b.text)}</p> : <p key={i}>{hl(b.text)}</p>))}
              <div className="prose-foot">
                {written ? <small>Written by Ivy from this slide. She filled in what the points leave out, so check it against your lecture.</small>
                  : notesBusy === `${deck.id}:${at}` ? <small><span className="typing" aria-hidden="true"><i /><i /><i /></span> Ivy is writing notes for this slide…</small>
                  : <>
                    <small>{notesError[`${deck.id}:${at}`] ?? 'The slide’s points, written out as sentences.'}</small>
                    <button className="chip-btn" onClick={writeNotes}>Ivy, fill in the details</button>
                  </>}
              </div>
            </div>
          )}
          {s.bullets.length > 0 && view === 'points' && (
            <ul className={`${s.page ? 'compact' : ''}${s.bullets.every((b) => /^\d+[.)]\s/.test(b)) ? ' numbered' : ''}`}>
              {s.bullets.map((b, i) => <li key={i} className={s.depth?.[i] ? `d${s.depth[i]}` : undefined}>{hl(b)}</li>)}
            </ul>
          )}
          {s.tables?.map((t, ti) => (
            <div className="slide-table" key={ti}>
              <table>
                {t.length > 1 && <thead><tr>{t[0].map((c, ci) => <th key={ci}>{hl(c)}</th>)}</tr></thead>}
                <tbody>{(t.length > 1 ? t.slice(1) : t).map((r, ri) => <tr key={ri}>{r.map((c, ci) => <td key={ci}>{hl(c)}</td>)}</tr>)}</tbody>
              </table>
            </div>
          ))}
          {s.questions && s.questions.length > 0 && (
            <details className="slide-notes" key={`q:${deck.id}:${at}`}>
              <summary>Questions to try · {s.questions.length}</summary>
              {s.questions.map((q, i) => <p key={i}>{hl(q)}</p>)}
            </details>
          )}
          {s.notes && (
            <details className="slide-notes" key={`${deck.id}:${at}`}>
              <summary>Lecturer’s notes</summary>
              {s.notes.split('\n').map((n, i) => <p key={i}>{hl(n)}</p>)}
            </details>
          )}
          {popup && (
            <div className="explain" style={{ left: popup.x, top: popup.y }} role="dialog" aria-label={`Explanation of ${popup.term}`}>
              <div className="explain-head">
                <h3 className="display">{popup.term[0].toUpperCase() + popup.term.slice(1)}</h3>
                <button className="icon-btn sm" aria-label="Close" onClick={() => setPopup(null)}><Close size={16} /></button>
              </div>
              {info ? (
                <>
                  <p>{info.text}</p>
                  {info.quote && <blockquote className="explain-quote">“{info.quote}”</blockquote>}
                  <small>{info.source === NOT_FOUND ? info.source : <>From your material · {info.at !== undefined && info.at !== at
                    ? <button className="link-btn" onClick={() => setSlide(info.at!)}>{info.source}</button> : info.source} · saved in Words</>}</small>
                </>
              ) : (
                <p className="typing" aria-label="Ivy is explaining"><i /><i /><i /></p>
              )}
            </div>
          )}
        </div>
        )}

        {tab && (
          <aside className="study" aria-label="Study panel">
            <div className="study-tabs" role="tablist">
              {(['explain', 'diagram', 'terms'] as Tab[]).map((t) => (
                <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>
                  {t === 'explain' ? 'Explain' : t === 'diagram' ? 'Diagram' : `Words${terms.length ? ` · ${terms.length}` : ''}`}
                </button>
              ))}
              <button className="icon-btn sm study-close" aria-label="Hide the study panel" onClick={() => setTab(null)}><Close size={14} /></button>
            </div>
            <div className="study-body" aria-live="polite">
              {s.cover && tab !== 'terms' && <p className="study-empty">This is the cover. From the first slide on, Ivy explains each slide here and draws a diagram for it.</p>}
              {!s.cover && tab === 'explain' && (summary ? (
                <>
                  <p className="study-lead">{summary.summary}</p>
                  {summary.points.length > 0 && (
                    <>
                      <h5>Remember</h5>
                      <ol className="study-points">{summary.points.map((p, i) => <li key={i}><span>{p.point}</span>{p.quote && p.quote !== p.point && <small>“{p.quote}”</small>}</li>)}</ol>
                    </>
                  )}
                  <small className="study-src">{summary.source === 'server' ? 'Ivy, from this slide and the ones around it' : 'From the slide’s own text, on this device. Log in and go online for Ivy’s fuller explanation.'}</small>
                </>
              ) : loading === 'explain' ? <p className="typing" aria-label="Ivy is explaining"><i /><i /><i /></p> : null)}
              {!s.cover && tab === 'diagram' && (drawing ? (
                <>
                  <h5 className="study-dtitle">{drawing.title}</h5>
                  <button className="mermaid-zoom" onClick={() => setZoom(true)} aria-label="Show the diagram bigger">
                    <MermaidView code={drawing.mermaid} onFail={() => failed(drawing.mermaid)} />
                    <span>Tap to enlarge</span>
                  </button>
                  {drawing.caption && <p className="study-caption">{drawing.caption}</p>}
                  <div className="study-row">
                    <small className="study-src">Ivy’s own diagram. It can add textbook background, so check it against your notes.</small>
                    <button className="chip-btn" disabled={loading === 'diagram'} onClick={() => draw(true)}>{loading === 'diagram' ? 'Drawing…' : 'Draw another'}</button>
                  </div>
                </>
              ) : loading === 'diagram' ? <p className="study-empty"><span className="typing" aria-hidden="true"><i /><i /><i /></span> Ivy is designing a diagram for this slide…</p>
                : (
                  <>
                    {local ? (
                      <>
                        {local.type !== 'mindmap' && local.type !== 'cycle' && <h5 className="study-dtitle">{local.title}</h5>}
                        <SlideDiagram d={local} />
                      </>
                    ) : <p className="study-empty">This slide has too little text to draw.</p>}
                    {why?.why === 'failed' ? (
                      <div className="study-row">
                        <small className="study-src">{why.message || 'Ivy couldn’t draw a diagram just now.'} Above is the slide’s own outline.</small>
                        <button className="chip-btn" onClick={() => draw(false)}>Try again</button>
                      </div>
                    ) : why?.why === 'none' ? (
                      <div className="study-row">
                        <small className="study-src">Ivy didn’t find an idea here that a diagram would make clearer, so this is the slide’s own outline.</small>
                        <button className="chip-btn" onClick={() => draw(true)}>Draw anyway</button>
                      </div>
                    ) : <small className="study-src">This is the slide’s own outline. When you’re logged in and online, Ivy designs her own diagram that explains the idea.</small>}
                  </>
                ))}
              {tab === 'terms' && (
                <ul className="side-terms">
                  {terms.map(([k, e]) => (
                    <li key={k}>
                      <button onClick={() => { if (e.at !== undefined) setSlide(e.at) }} disabled={e.at === undefined}>
                        <b>{k[0].toUpperCase() + k.slice(1)}</b>
                        <span>{e.text}</span>
                        <small>{e.source}</small>
                      </button>
                    </li>
                  ))}
                  {!terms.length && <li className="side-empty">Highlight a word on the slide to have it explained. Each one is kept here, so this becomes your glossary for the deck.</li>}
                </ul>
              )}
            </div>
          </aside>
        )}
      </div>

      {zoom && drawing && (
        <div className="dg-overlay" role="dialog" aria-label={drawing.title} onClick={() => setZoom(false)}>
          <div className="dg-overlay-card" onClick={(e) => e.stopPropagation()}>
            <div className="explain-head"><h3 className="display">{drawing.title}</h3><button className="icon-btn sm" aria-label="Close" onClick={() => setZoom(false)}><Close size={16} /></button></div>
            <MermaidView code={drawing.mermaid} big onFail={() => { setZoom(false); failed(drawing.mermaid) }} />
            {drawing.caption && <p className="study-caption">{drawing.caption}</p>}
          </div>
        </div>
      )}

      <div className="strip">
        <button className="glass icon-btn sm" aria-label={`Previous ${unit.toLowerCase()}`} disabled={at === 0} onClick={() => setSlide(at - 1)}>‹</button>
        <input className="strip-search" type="search" placeholder="Find…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label={`Find in these ${unit.toLowerCase()}s`} />
        <ol ref={strip} aria-label={`${unit}s`}>
          {found.map(({ x, i }) => (
            <li key={i}>
              <button className={`${i === at ? 'on' : ''}${x.section ? ' section' : ''}`} onClick={() => setSlide(i)} aria-current={i === at ? 'true' : undefined} title={x.title}>
                {x.cover ? <span className="t">Cover</span> : <><span className="n">{deck.start + i}</span><span className="t">{x.title}</span></>}
              </button>
            </li>
          ))}
          {!found.length && <li className="strip-empty">Nothing mentions “{query.trim()}”.</li>}
        </ol>
        <button className="glass icon-btn sm" aria-label={`Next ${unit.toLowerCase()}`} disabled={at === deck.slides.length - 1} onClick={() => setSlide(at + 1)}>›</button>
      </div>
    </div>
  )
}
