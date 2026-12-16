import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Book, Close, Pen } from '../components/Icons'
import { meRequest } from '../data/authApi'
import { libraryNow, type Material } from '../data/library'
import type { SlideText } from '../lib/extract'
import { definitionScore, fromTable, sentencesOf, slideMaterial, slideSentences, summarizeSlide, type SlideSummary } from '../lib/slideText'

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
const SUMMARIES = 'dearivy.slideExplain.v1'
type Summaries = Record<string, Record<number, SlideSummary>>
const PLACE = 'dearivy.lecture.place.v1'
const SIDE = 'dearivy.lecture.side'

const NOT_FOUND = 'No matching source'

export interface Deck { parts?: boolean; id: string; course: string; title: string; total: number; start: number; slides: (SlideText & { kicker: string })[] }
/**
 * A note's slides, or, for notes without any (Word files, notes-style PDFs, text, files read before their
 * slides were kept), one page per part of the note, so every upload can be opened in Lecture mode.
 */
export const deckFrom = (m: Material): Deck => {
  const slides: Deck['slides'] = m.slides.length
    ? m.slides.map((s) => ({ ...s, kicker: m.title }))
    : m.sections.map((s) => ({
      kicker: m.title, title: s.title, bullets: s.paragraphs.filter(Boolean),
      image: s.blocks?.find((b) => b.image)?.image,
    })).filter((s) => s.bullets.length || s.image)
  return { id: m.id, course: m.topic, title: m.title, total: slides.length, start: 1, slides, ...(m.slides.length ? {} : { parts: true }) }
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
    r = await meRequest('/explain', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ term, sentence, title: deck.slides[here]?.title, material: around(deck, here, 11_500) }),
    })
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
    const r = await meRequest('/explain', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slide: true, material: slideMaterial(deck.slides[here]), context: around(deck, here, 5_500, true) }),
    })
    if (!r || !r.ok) return null
    const out = (await r.json().catch(() => null)) as { found?: boolean; summary?: string; points?: { point: string; quote: string }[] } | null
    return out?.found && out.summary ? { summary: out.summary, points: out.points ?? [], source: 'server' } : null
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

const searchText = (s: SlideText) => slideMaterial(s).toLowerCase()

/**
 * Lecture mode (Figure 4.3): the light mode. Highlight a word to get an explanation from the student's slides,
 * or have the whole slide explained. The slide list finds any slide by its words, and saved terms gather in a glossary.
 */
export function LectureMode({ slide, setSlide, deck, decks, onDeck }: { slide: number; setSlide: (i: number) => void; deck: Deck; decks: Deck[]; onDeck: (id: string) => void }) {
  const at = Math.max(0, Math.min(slide, deck.slides.length - 1))
  const [savedAll, setSavedAll] = useState<Saved>(loadSaved)
  const known = savedAll[deck.id] ?? {}
  const saved = Object.keys(known)
  const [popup, setPopup] = useState<Popup | null>(null)
  const [side, setSide] = useState<'slides' | 'terms' | null>(() => window.innerWidth <= 900 ? null : (localStorage.getItem(SIDE) as 'slides' | 'terms' | null) ?? (window.innerWidth > 1100 ? 'slides' : null))
  const [query, setQuery] = useState('')
  const [summaries, setSummaries] = useState<Summaries>(() => read<Summaries>(SUMMARIES, {}))
  const [explainOn, setExplainOn] = useState(false)
  const [loading, setLoading] = useState(false)
  const card = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLElement>(null)
  const s = deck.slides[at]
  const summary = summaries[deck.id]?.[at]

  useEffect(() => { if (side) localStorage.setItem(SIDE, side); else localStorage.removeItem(SIDE) }, [side])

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
    if ((sel.anchorNode?.parentElement as HTMLElement | null)?.closest('.explain, .slide-explain')) return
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

  // "Explain this slide": a summary and the key points, from the explainer or worked out here, saved per slide.
  useEffect(() => {
    if (!explainOn || summary) return
    let gone = false
    const deckId = deck.id, here = at, slideNow = deck.slides[at]
    setLoading(true)
    // Wait a moment, so flicking through slides doesn't ask about every one.
    const wait = window.setTimeout(async () => {
      const info = (await summaryFromServer(deck, here)) ?? summarizeSlide(slideNow)
      const all = read<Summaries>(SUMMARIES, {})
      // Summaries worked out on the device aren't saved, so the explainer can be asked again next time.
      if (info.source === 'server') { all[deckId] = { ...all[deckId], [here]: info }; write(SUMMARIES, all) }
      if (!gone) { setSummaries({ ...all, [deckId]: { ...all[deckId], [here]: info } }); setLoading(false) }
    }, 700)
    return () => { gone = true; clearTimeout(wait); setLoading(false) }
  }, [explainOn, summary, deck, at])

  useEffect(() => { setPopup(null); card.current?.scrollTo({ top: 0 }) }, [at, deck.id])
  useEffect(() => setQuery(''), [deck.id])
  // Bring the explanation into view when it is asked for or arrives.
  useEffect(() => { if (explainOn && (summary || loading)) panel.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }, [explainOn, summary, loading])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement | null)?.closest('input, textarea, select')) return
      if (e.key === 'Escape') setPopup(null)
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
  const snippet = (x: SlideText) => {
    if (!q || x.title.toLowerCase().includes(q)) return null
    const hit = slideSentences(x).find((y) => y.text.toLowerCase().includes(q))?.text ?? ''
    const k = hit.toLowerCase().indexOf(q)
    if (!hit) return null
    const from = k > 40 ? hit.lastIndexOf(' ', k - 30) + 1 : 0
    return `${from > 0 ? '…' : ''}${hit.slice(from, k + q.length + 50)}`
  }
  const terms = Object.entries(known).sort((a, b) => a[0].localeCompare(b[0]))

  const info = popup?.info ?? null
  const hl = (t: string) => withTerms(t, saved, open)
  return (
    <div className={`lecture${side ? ' with-side' : ''}`}>
      <div className="lecture-head">
        <div className="lecture-head-l">
          <button className={`chip-btn${side ? ' on' : ''}`} onClick={() => setSide(side ? null : 'slides')} aria-pressed={!!side} aria-label="Slide list and saved terms">
            <Book size={15} /> Slides
          </button>
          {decks.length > 1 ? (
            <select className="deck-pick" value={deck.id} onChange={(e) => onDeck(e.target.value)} aria-label="Slides">
              {decks.map((d) => <option key={d.id} value={d.id}>{d.course} · {d.title}</option>)}
            </select>
          ) : <span>{deck.course} · {deck.title}</span>}
        </div>
        <div className="lecture-head-r">
          <span className="lecture-tip"><Pen size={14} /> Highlight any word to explain it</span>
          <button className={`chip-btn accent${explainOn ? ' on' : ''}`} onClick={() => setExplainOn(!explainOn)} aria-pressed={explainOn}>
            {explainOn ? 'Hide explanation' : 'Explain this slide'}
          </button>
        </div>
      </div>

      <div className="lecture-body">
        {side && (
          <aside className="lecture-side" aria-label="Slide list">
            <div className="side-tabs" role="tablist">
              <button role="tab" aria-selected={side === 'slides'} className={side === 'slides' ? 'on' : ''} onClick={() => setSide('slides')}>Slides</button>
              <button role="tab" aria-selected={side === 'terms'} className={side === 'terms' ? 'on' : ''} onClick={() => setSide('terms')}>Saved terms{terms.length ? ` · ${terms.length}` : ''}</button>
              <button className="icon-btn sm side-close" aria-label="Close the slide list" onClick={() => setSide(null)}><Close size={14} /></button>
            </div>
            {side === 'slides' ? (
              <>
                <input className="side-search" type="search" placeholder="Find in these slides" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Find in these slides" />
                <ol className="side-list">
                  {found.map(({ x, i }) => (
                    <li key={i}>
                      <button className={i === at ? 'on' : ''} onClick={() => setSlide(i)} aria-current={i === at ? 'true' : undefined}>
                        <span className="n">{deck.start + i}</span>
                        <span className="t">
                          <b className={x.section ? 'section' : ''}>{x.title}</b>
                          {snippet(x) && <small>{snippet(x)}</small>}
                        </span>
                        {x.notes && <span className="tag" title="Has the lecturer’s notes">notes</span>}
                      </button>
                    </li>
                  ))}
                  {!found.length && <li className="side-empty">No slide mentions “{query.trim()}”.</li>}
                </ol>
              </>
            ) : (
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
                {!terms.length && <li className="side-empty">Words you highlight are saved here with their explanation, so this becomes your glossary for the deck.</li>}
              </ul>
            )}
          </aside>
        )}

        <div className="slide" ref={card} onMouseUp={onSelect}>
          <p className="slide-kicker">{s.kicker} · {deck.parts ? 'Part' : 'Slide'} {deck.start + at}</p>
          {s.page ? (
            // A slide-style PDF or a scan: the slide itself first, then its text to highlight.
            <>
              {s.image && <img className="slide-image whole" src={s.image} alt={`Slide ${deck.start + at}`} />}
              <p className="slide-textlabel">Text on this slide · highlight any of it</p>
              <h3 className="slide-subtitle">{hl(s.title)}</h3>
            </>
          ) : (
            <>
              <h2 className="display slide-title">{hl(s.title)}</h2>
              {s.image && <img className="slide-image" src={s.image} alt="" />}
            </>
          )}
          {s.bullets.length > 0 && (
            <ul className={s.page ? 'compact' : ''}>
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
          {s.notes && (
            <aside className="slide-notes">
              <h4>Lecturer’s notes</h4>
              {s.notes.split('\n').map((n, i) => <p key={i}>{hl(n)}</p>)}
            </aside>
          )}
          {explainOn && (
            <section className="slide-explain" aria-live="polite" ref={panel}>
              <h4>What this slide says</h4>
              {summary ? (
                <>
                  <p>{summary.summary}</p>
                  {summary.points.length > 0 && (
                    <>
                      <h5>Key points</h5>
                      <ol>{summary.points.map((p, i) => <li key={i}>{p.point}{p.quote && p.quote !== p.point && <small>From the slide: “{p.quote}”</small>}</li>)}</ol>
                    </>
                  )}
                  <small className="slide-explain-src">
                    {summary.source === 'server' ? 'Explained from this slide and the ones around it · saved' : 'Put together from the slide’s own text on this device. Log in and go online for a fuller explanation.'}
                  </small>
                </>
              ) : loading ? <p className="typing" aria-label="Ivy is explaining"><i /><i /><i /></p> : null}
            </section>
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
                    ? <button className="link-btn" onClick={() => setSlide(info.at!)}>{info.source}</button> : info.source} · saved, tap the word again anytime</>}</small>
                </>
              ) : (
                <p className="typing" aria-label="Ivy is explaining"><i /><i /><i /></p>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="slide-nav">
        <button className="glass icon-btn sm" aria-label="Previous slide" disabled={at === 0} onClick={() => setSlide(at - 1)}>‹</button>
        <span>{deck.start + at} / {deck.total}</span>
        <button className="glass icon-btn sm" aria-label="Next slide" disabled={at === deck.slides.length - 1} onClick={() => setSlide(at + 1)}>›</button>
      </div>
    </div>
  )
}
