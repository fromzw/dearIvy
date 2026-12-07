import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react'
import { Close, Pen } from '../components/Icons'
import { libraryNow, type Material } from '../data/library'
import { glossary, lecture, type Slide } from '../data/sample'

interface Popup { term: string; x: number; y: number; loading: boolean }

export interface Deck { id: string; course: string; title: string; total: number; start: number; slides: (Slide & { image?: string })[] }
export const sampleDeck: Deck = { id: 'sample', ...lecture }
export const deckFrom = (m: Material): Deck => ({
  id: m.id, course: m.topic, title: m.title, total: m.slides.length, start: 1,
  slides: m.slides.map((s) => ({ kicker: m.title, title: s.title, bullets: s.bullets, image: s.image })),
})

const sentencesOf = (t: string) => t.match(/[^.!?]+[.!?]*/g)?.map((x) => x.trim()) ?? []

/** An explanation from the student's own material: the glossary first, then a sentence that defines the term in this deck or any other note. */
function explain(term: string, deck: Deck, here: number) {
  const hit = glossary[term.toLowerCase()]
  if (hit) return hit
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
    : { text: `“${term}” doesn’t appear elsewhere in your slides or notes yet, so Ivy can’t explain it from your own material. Try a nearby phrase.`, source: 'No matching source' }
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
  const [saved, setSaved] = useState<string[]>(['transitive dependency'])
  const [popup, setPopup] = useState<Popup | null>(null)
  const card = useRef<HTMLDivElement>(null)
  const s = lecture.slides[slide]

  const place = (rect: DOMRect) => {
    const box = card.current!.getBoundingClientRect()
    const x = Math.min(Math.max(rect.left - box.left, 16), box.width - 376)
    return { x, y: rect.bottom - box.top + 10 }
  }

  const open = (term: string, el: HTMLElement) => setPopup({ term, ...place(el.getBoundingClientRect()), loading: false })

  const onSelect = () => {
    const sel = window.getSelection()
    const text = sel?.toString().trim().replace(/\s+/g, ' ')
    if (!sel || !text || text.length > 48 || !card.current?.contains(sel.anchorNode)) return
    const pos = place(sel.getRangeAt(0).getBoundingClientRect())
    const known = saved.some((t) => t.toLowerCase() === text.toLowerCase())
    setPopup({ term: text, ...pos, loading: !known })
    if (!known) {
      window.setTimeout(() => {
        setPopup((p) => (p && p.term === text ? { ...p, loading: false } : p))
        if (explain(text, deck, slide).source !== 'No matching source') setSaved((prev) => [...prev, text.toLowerCase()])
      }, 900)
    }
    sel.removeAllRanges()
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

  const info = popup && !popup.loading ? explain(popup.term, deck, slide) : null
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
                <small>{info.source === 'No matching source' ? info.source : `From your slides · ${info.source} · saved, tap the word again anytime`}</small>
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
