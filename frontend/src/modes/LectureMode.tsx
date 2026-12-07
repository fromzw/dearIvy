import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react'
import { Close, Pen } from '../components/Icons'
import { glossary, lecture } from '../data/sample'

interface Popup { term: string; x: number; y: number; loading: boolean }

function explain(term: string) {
  const hit = glossary[term.toLowerCase()]
  return hit ?? { text: `“${term}” doesn’t appear elsewhere in your slides or notes yet, so Ivy can’t explain it from your own material. Try a nearby phrase.`, source: 'No matching source' }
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
export function LectureMode({ slide, setSlide }: { slide: number; setSlide: (i: number) => void }) {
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
        if (glossary[text.toLowerCase()]) setSaved((prev) => [...prev, text.toLowerCase()])
      }, 900)
    }
    sel.removeAllRanges()
  }

  useEffect(() => setPopup(null), [slide])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPopup(null)
      if (e.key === 'ArrowRight' && slide < lecture.slides.length - 1) setSlide(slide + 1)
      if (e.key === 'ArrowLeft' && slide > 0) setSlide(slide - 1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [slide, setSlide])

  const info = popup && !popup.loading ? explain(popup.term) : null
  return (
    <div className="lecture">
      <div className="lecture-head">
        <span>{lecture.course} · {lecture.title}</span>
        <span><Pen size={14} /> Highlight any word for an explanation</span>
      </div>
      <div className="slide" ref={card} onMouseUp={onSelect}>
        <p className="slide-kicker">{s.kicker}</p>
        <h2 className="display slide-title">{s.title}</h2>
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
