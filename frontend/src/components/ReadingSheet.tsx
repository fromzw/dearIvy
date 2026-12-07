import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Note, SubChapter } from '../data/mock'

interface Props {
  note: Note
  sub: SubChapter
  finished: boolean
  onFinish: () => void
  onClose: () => void
  nextTitle?: string
  onNext?: () => void
  onPart?: (i: number) => void
  picker?: ReactNode // the note chooser, shown in the header
}

/** Light reading sheet (Figure 4.2a). Scroll depth feeds the reading progress bar. */
export function ReadingSheet({ note, sub, finished, onFinish, onClose, nextTitle, onNext, onPart, picker }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const [read, setRead] = useState(0)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const update = () => {
      const max = el.scrollHeight - el.clientHeight
      setRead(max <= 0 ? 1 : Math.min(1, el.scrollTop / max))
    }
    update()
    el.addEventListener('scroll', update)
    return () => el.removeEventListener('scroll', update)
  }, [sub.id])

  const index = note.subChapters.findIndex((s) => s.id === sub.id)
  return (
    <article className="sheet">
      <header className="sheet-head">
        <div className="crumbs">
          <span>{note.topic} · {note.title}</span>
          {onPart && note.subChapters.length > 1 ? (
            <select className="part-select" aria-label="Part" value={index} onChange={(e) => onPart(Number(e.target.value))}>
              {note.subChapters.map((s, i) => <option key={s.id} value={i}>Part {i + 1} · {s.title}</option>)}
            </select>
          ) : <span> · Part {index + 1} of {note.subChapters.length}</span>}
        </div>
        <div className="sheet-links">
          {picker}
          <button className="link-btn" onClick={onClose}>Back to timer</button>
        </div>
      </header>
      <div className="sheet-progress" aria-hidden="true"><span style={{ width: `${read * 100}%` }} /></div>
      <div className="sheet-body" ref={ref}>
        <h2 className="display">{sub.title}</h2>
        {sub.paragraphs.map((p, i) => <p key={i}>{p}</p>)}
      </div>
      <footer className="sheet-foot">
        <span>{Math.round(read * 100)}% read</span>
        <div className="foot-actions">
          {finished && nextTitle && <button className="btn btn-ghost" onClick={onNext}>Next: {nextTitle}</button>}
          <button className="btn btn-accent" onClick={onFinish} disabled={finished}>
            {finished ? 'Finished' : 'Mark as finished'}
          </button>
        </div>
      </footer>
    </article>
  )
}
