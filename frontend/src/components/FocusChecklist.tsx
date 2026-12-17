import { useLayoutEffect, useState } from 'react'
import { Check, Chevron, ListCheck, Plus } from './Icons'
import { addTask, toggleTask, type Task } from '../data/checklist'

const FOLD = 'dearivy.checklistFolded'
const readFold = () => { try { return localStorage.getItem(FOLD) === '1' } catch { return false } }

/** small checklist panel on the focus screen, so you can tick things off without opening the menu */
export function FocusChecklist({ tasks, set, onOpen, reading }: { tasks: Task[]; set: (xs: Task[]) => void; onOpen: () => void; reading: boolean }) {
  const [folded, setFolded] = useState(readFold)
  // line the panel up with the middle of the timer, not the middle of the window (the buttons under the timer push it up)
  const [mid, setMid] = useState<number | null>(null)
  useLayoutEffect(() => {
    if (reading) { setMid(null); return }
    let ro: ResizeObserver | null = null
    const measure = () => {
      const el = document.querySelector('.focus .timer-wrap')
      if (!el) return setMid(null)
      const r = el.getBoundingClientRect()
      setMid(Math.round(r.top + r.height / 2))
    }
    const el = document.querySelector('.focus .timer-wrap')
    if (el && typeof ResizeObserver !== 'undefined') { ro = new ResizeObserver(measure); ro.observe(el) }
    measure()
    // the timer can still shift a bit after it fits itself to the screen, so check again shortly after
    const t1 = window.setTimeout(measure, 300), t2 = window.setTimeout(measure, 1200)
    window.addEventListener('resize', measure)
    return () => { ro?.disconnect(); window.clearTimeout(t1); window.clearTimeout(t2); window.removeEventListener('resize', measure) }
  }, [reading])
  const pos = mid !== null ? { top: mid } : undefined
  const [draft, setDraft] = useState('')
  const [adding, setAdding] = useState(false)
  const fold = (v: boolean) => { setFolded(v); try { localStorage.setItem(FOLD, v ? '1' : '0') } catch { /* storage blocked */ } }
  const done = tasks.filter((t) => t.done).length
  const left = tasks.length - done
  const add = () => { if (draft.trim()) set(addTask(tasks, draft)); setDraft(''); setAdding(false) }

  if (folded) {
    return (
      <button className={`focus-cl-pill glass ${reading ? 'in-reading' : ''}`} style={pos} onClick={() => fold(false)} aria-label="Show checklist">
        <ListCheck size={16} /><span>{tasks.length ? `${left} left` : 'Checklist'}</span>
      </button>
    )
  }
  return (
    <>
    {reading && (
      // when the reading sheet leaves no room beside it, a pill that opens the full checklist instead
      <button className="focus-cl-pill glass in-reading fcl-narrow" onClick={onOpen} aria-label="Open checklist">
        <ListCheck size={16} /><span>{tasks.length ? `${left} left` : 'Checklist'}</span>
      </button>
    )}
    <aside className={`focus-cl glass ${reading ? 'in-reading' : ''}`} style={pos} aria-label="Study checklist">
      <div className="fcl-head">
        <button className="fcl-title" onClick={onOpen} title="Open the full checklist"><ListCheck size={16} /> Checklist</button>
        <small className="muted">{tasks.length ? `${done}/${tasks.length}` : ''}</small>
        <button className="link-btn fcl-fold" onClick={() => fold(true)} aria-label="Hide checklist"><Chevron size={14} /></button>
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
