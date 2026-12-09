import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react'
import { Close, Pen } from '../components/Icons'
import { meRequest } from '../data/authApi'
import { libraryNow, type Material } from '../data/library'
import type { Slide } from '../data/sample'

interface Explanation { text: string; source: string; quote?: string }
interface Popup { term: string; x: number; y: number; info: Explanation | null }

// Saved explanations (TERM_HIGHLIGHT), per deck, kept on this device so a highlighted term opens again at once.
const TERMS = 'dearivy.terms.v1'
type Saved = Record<string, Record<string, Explanation>>
const loadSaved = (): Saved => { try { return JSON.parse(localStorage.getItem(TERMS) ?? '{}') as Saved } catch { return {} } }
function saveTerm(deck: string, term: string, e: Explanation) {
  const all = loadSaved()
  all[deck] = { ...all[deck], [term.toLowerCase()]: e }
  try { localStorage.setItem(TERMS, JSON.stringify(all)) } catch { /* storage full: kept for this visit */ }
}

const NOT_FOUND = 'No matching source'
/**
 * An explanation written by the explainer on DearIvy's server (functions/lib/cards.ts) from this slide and
 * the rest of the deck, checked against them. null when the server can't be asked (offline, logged out, not set up).
 */
async function explainWithServer(term: string, deck: Deck, here: number): Promise<Explanation | null> {
  const slideText = (i: number) => { const x = deck.slides[i]; return x ? [x.title, ...x.bullets].join('\n') : '' }
  const sentence = sentencesOf(deck.slides[here]?.bullets.join(' ') ?? '').find((x) => x.toLowerCase().includes(term.toLowerCase())) ?? ''
  // The current slide first, then the slides around it, up to the length the server takes.
  const order = [here, ...deck.slides.map((_, i) => i).filter((i) => i !== here).sort((a, b) => Math.abs(a - here) - Math.abs(b - here))]
  let material = ''
  for (const i of order) { const t = slideText(i); if (material.length + t.length > 11_500) break; material += `${t}\n\n` }
  let r: Response | null
  try {
    r = await meRequest('/explain', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ term, sentence, material }) })
  } catch { return null }
  if (!r || !r.ok) return null
  const out = (await r.json().catch(() => null)) as { found?: boolean; text?: string; quote?: string } | null
  if (!out) return null
  if (!out.found || !out.text) return { text: '', source: NOT_FOUND }
  const at = deck.slides.findIndex((x) => [x.title, ...x.bullets].join(' ').toLowerCase().includes((out.quote ?? '').toLowerCase().slice(0, 60)))
  return { text: out.text, quote: out.quote, source: `${deck.title}${at >= 0 ? `, slide ${deck.start + at}` : ''}` }
}

export interface Deck { id: string; course: string; title: string; total: number; start: number; slides: (Slide & { image?: string })[] }
export const deckFrom = (m: Material): Deck => ({
  id: m.id, course: m.topic, title: m.title, total: m.slides.length, start: 1,
  slides: m.slides.map((s) => ({ kicker: m.title, title: s.title, bullets: s.bullets, image: s.image })),
})

const sentencesOf = (t: string) => t.match(/[^.!?]+[.!?]*/g)?.map((x) => x.trim()) ?? []

/** The device's own explanation: a sentence that defines the term in this deck or any other note. */
function explainHere(term: string, deck: Deck, here: number): Explanation {
  const t = term.toLowerCase()
  const pool: { text: string; source: string; at: number }[] = []
  deck.slides.forEach((s, i) => [s.title, ...s.bullets].forEach((b) => sentencesOf(b).forEach((x) => pool.push({ text: x, source: `${deck.title}, slide ${deck.start + i}`, at: i }))))
  for (const m of libraryNow()) {
    if (m.id === deck.id || m.status !== 'ready') continue
    m.sections.forEach((s) => s.paragraphs.forEach((p) => sentencesOf(p).forEach((x) => pool.push({ text: x, source: `${m.title} · ${s.title}`, at: -1 }))))
  }
  const score = (x: { text: string; at: number }) => {
    const l = x.text.toLowerCase()
    let v = 0
    if (new RegExp(`^(an? |the )?${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b[^.]{0,20}\\b(is|are|means|refers to|describes)\\b`).test(l)) v += 5
    if (/\b(is|are|means|refers to|defined)\b/.test(l)) v += 1
    if (x.at === here) v -= 0.5 // the slide they're on already says it
    return v + Math.min(1, x.text.length / 160)
  }
  const best = pool.filter((x) => x.text.toLowerCase().includes(t) && x.text.length > term.length + 25).sort((a, b) => score(b) - score(a))[0]
  return best ? { text: best.text, source: best.source }
    : { text: `“${term}” isn’t explained in your slides or notes yet, so Ivy can’t explain it from your own material. Try a nearby phrase.`, source: NOT_FOUND }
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

/** Lecture mode (Figure 4.3): the light mode. Highlight a word to get an explanation from the student's slides. */
export function LectureMode({ slide, setSlide, deck, decks, onDeck }: { slide: number; setSlide: (i: number) => void; deck: Deck; decks: Deck[]; onDeck: (id: string) => void }) {
  const lecture = deck
  const [savedAll, setSavedAll] = useState<Saved>(loadSaved)
  const known = savedAll[deck.id] ?? {}
  const saved = Object.keys(known)
  const [popup, setPopup] = useState<Popup | null>(null)
  const card = useRef<HTMLDivElement>(null)
  const s = lecture.slides[slide]

  const place = (rect: DOMRect) => {
    const box = card.current!.getBoundingClientRect()
    const x = Math.min(Math.max(rect.left - box.left, 16), box.width - 376)
    return { x, y: rect.bottom - box.top + 10 }
  }

  const open = (term: string, el: HTMLElement) => setPopup({ term, ...place(el.getBoundingClientRect()), info: known[term.toLowerCase()] ?? explainHere(term, deck, slide) })

  const onSelect = () => {
    const sel = window.getSelection()
    const text = sel?.toString().trim().replace(/\s+/g, ' ')
    if (!sel || !text || text.length > 100 || !card.current?.contains(sel.anchorNode)) return
    const pos = place(sel.getRangeAt(0).getBoundingClientRect())
    const before = known[text.toLowerCase()]
    setPopup({ term: text, ...pos, info: before ?? null })
    sel.removeAllRanges()
    if (before) return
    const deckId = deck.id, at = slide
    void (async () => {
      const fromServer = await explainWithServer(text, deck, at)
      // If the explainer can't be reached or the slides don't cover the term, look through all the student's notes here.
      const info = fromServer && fromServer.source !== NOT_FOUND ? fromServer : explainHere(text, deck, at)
      if (info.source !== NOT_FOUND) { saveTerm(deckId, text, info); setSavedAll(loadSaved()) }
      setPopup((p) => (p && p.term === text ? { ...p, info } : p))
    })()
  }

  useEffect(() => setPopup(null), [slide, deck.id])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPopup(null)
      if (e.key === 'ArrowRight' && slide < lecture.slides.length - 1) setSlide(slide + 1)
      if (e.key === 'ArrowLeft' && slide > 0) setSlide(slide - 1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [slide, setSlide])

  const info = popup?.info ?? null
  return (
    <div className="lecture">
      <div className="lecture-head">
        {decks.length > 1 ? (
          <select className="deck-pick" value={deck.id} onChange={(e) => onDeck(e.target.value)} aria-label="Slides">
            {decks.map((d) => <option key={d.id} value={d.id}>{d.course} · {d.title}</option>)}
          </select>
        ) : <span>{lecture.course} · {lecture.title}</span>}
        <span><Pen size={14} /> Highlight any word for an explanation</span>
      </div>
      <div className="slide" ref={card} onMouseUp={onSelect}>
        <p className="slide-kicker">{s.kicker}</p>
        <h2 className="display slide-title">{s.title}</h2>
        {s.image && <img className="slide-image" src={s.image} alt="" />}
        <ul>
          {s.bullets.map((b, i) => <li key={i}>{withTerms(b, saved, open)}</li>)}
        </ul>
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
                <small>{info.source === NOT_FOUND ? info.source : `From your material · ${info.source} · saved, tap the word again anytime`}</small>
              </>
            ) : (
              <p className="typing" aria-label="Ivy is explaining"><i /><i /><i /></p>
            )}
          </div>
        )}
      </div>
      <div className="slide-nav">
        <button className="glass icon-btn sm" aria-label="Previous slide" disabled={slide === 0} onClick={() => setSlide(slide - 1)}>‹</button>
        <span>{lecture.start + slide} / {lecture.total}</span>
        <button className="glass icon-btn sm" aria-label="Next slide" disabled={slide === lecture.slides.length - 1} onClick={() => setSlide(slide + 1)}>›</button>
      </div>
    </div>
  )
}
