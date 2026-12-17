import { useLayoutEffect, useState } from 'react'
import { Check, Chevron, ListCheck, Minus, Plus } from './Icons'
import { addTask, toggleTask, type Task } from '../data/checklist'

const FOLD = 'dearivy.checklistFolded'
const readFold = () => { try { return localStorage.getItem(FOLD) === '1' } catch { return false } }

/** small checklist panel on the focus screen, so you can tick things off without opening the menu */
export function FocusChecklist({ tasks, set, onOpen, reading, quoteShown }: { tasks: Task[]; set: (xs: Task[]) => void; onOpen: () => void; reading: boolean; quoteShown: boolean }) {
  const [folded, setFolded] = useState(readFold)
  // sits under the quote card on the right, same width as it, so the two line up
  const [at, setAt] = useState<{ top: number; width: number | null } | null>(null)
  // measured before the screen paints whenever the quote shows or hides, and a ResizeObserver follows
  // its height as quotes change, so the panel moves in the same frame as the quote card
  useLayoutEffect(() => {
    const q = document.querySelector('.zone.z-tr')
    const measure = () => {
      if (!q) return setAt(null)
      const r = q.getBoundingClientRect()
      const width = q.classList.contains('quote-pill') ? null : Math.round(r.width)
      const top = Math.round(r.bottom + 14)
      setAt((old) => (old && old.top === top && old.width === width ? old : { top, width }))
    }
    measure()
    const ro = q && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null
    if (q) ro?.observe(q)
    window.addEventListener('resize', measure)
    return () => { ro?.disconnect(); window.removeEventListener('resize', measure) }
  }, [quoteShown, reading])
  const pos = at ? { top: at.top, ...(at.width ? { width: at.width } : {}), maxHeight: `calc(100vh - ${at.top + 130}px)` } : undefined
  const [draft, setDraft] = useState('')
  const [adding, setAdding] = useState(false)
  const fold = (v: boolean) => { setFolded(v); try { localStorage.setItem(FOLD, v ? '1' : '0') } catch { /* storage blocked */ } }
  const done = tasks.filter((t) => t.done).length
  const left = tasks.length - done
  const add = () => { if (draft.trim()) set(addTask(tasks, draft)); setDraft(''); setAdding(false) }

  // folded: a pill that looks like the hidden quote's pill, right under it
  const pillText = tasks.length ? `${left} left` : ''
  if (folded) {
    return (
      <button className={`focus-cl-pill quote-pill glass ${reading ? 'in-reading' : ''}`} style={at ? { top: at.top } : undefined} onClick={() => fold(false)}
        aria-expanded={false} aria-label="Show checklist" title="Show checklist">
        <span className="quote-dot" />Checklist{pillText && <span className="fcl-pill-count">{pillText}</span>}<Chevron size={14} />
      </button>
    )
  }
  return (
    <>
    {reading && (
      // when the reading sheet leaves no room beside it, a pill that opens the full checklist instead
      <button className="focus-cl-pill quote-pill glass in-reading fcl-narrow" style={at ? { top: at.top } : undefined} onClick={onOpen} aria-label="Open checklist">
        <span className="quote-dot" />Checklist{pillText && <span className="fcl-pill-count">{pillText}</span>}<Chevron size={14} />
      </button>
    )}
    <aside className={`focus-cl glass ${reading ? 'in-reading' : ''}`} style={pos} aria-label="Study checklist">
      <div className="fcl-head">
        <button className="fcl-title" onClick={onOpen} title="Open the full checklist"><ListCheck size={16} /> Checklist</button>
        <small className="muted">{tasks.length ? `${done}/${tasks.length}` : ''}</small>
        <button className="icon-btn plain sm quote-hide" onClick={() => fold(true)} aria-expanded aria-label="Hide checklist" title="Hide checklist"><Minus size={16} /></button>
      </div>
      {tasks.length > 0 && <span className="bar fcl-bar"><span style={{ width: `${(done / tasks.length) * 100}%` }} /></span>}
      <ul className="fcl-list">
        {tasks.map((t) => (
          <li key={t.id} className={t.done ? 'done' : ''}>
            <button className={`cl-tick ${t.done ? 'on' : ''}`} role="checkbox" aria-checked={t.done} aria-label={t.text}
              onClick={() => set(toggleTask(tasks, t.id))}>{t.done && <Check size={12} />}</button>
            <span>{t.text}</span>
          </li>
        ))}
      </ul>
      {!tasks.length && !adding && <p className="muted small fcl-empty">Write down what you want to get through this session.</p>}
      {adding ? (
        <form className="fcl-add" onSubmit={(e) => { e.preventDefault(); add() }}>
          <input autoFocus className="site-input" placeholder="New item" maxLength={200} value={draft} aria-label="New checklist item"
            onChange={(e) => setDraft(e.target.value)} onBlur={add} onKeyDown={(e) => { if (e.key === 'Escape') { setDraft(''); setAdding(false) } }} />
        </form>
      ) : (
        <button className="link-btn fcl-new" onClick={() => setAdding(true)}><Plus size={14} /> Add item</button>
      )}
    </aside>
    </>
  )
}
