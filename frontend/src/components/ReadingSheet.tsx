import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react'
import type { Note, SubChapter } from '../data/mock'
import type { Block } from '../lib/extract'

interface Props {
  note: Note
  sub: SubChapter
  finished: boolean
  onFinish: () => void
  readSecs: number
  needSecs: number
  onClose: () => void
  nextTitle?: string
  onNext?: () => void
  prevTitle?: string
  onPrev?: () => void
  onPart?: (i: number) => void
  picker?: ReactNode // the note chooser, shown in the header
}

/**
 * Light reading sheet (Figure 4.2a). Scroll depth feeds the reading progress bar. A part can be marked as
 * finished once the student has scrolled to its end and spent at least half its estimated reading time on it
 * (Section 4.8.2), so cards can't be collected by skipping through.
 */
export function ReadingSheet({ note, sub, finished, onFinish, readSecs, needSecs, onClose, nextTitle, onNext, prevTitle, onPrev, onPart, picker }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const [read, setRead] = useState(0)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const update = () => {
      const max = el.scrollHeight - el.clientHeight
      setRead(max <= 0 ? 1 : Math.min(1, el.scrollTop / max))
    }
    el.scrollTop = 0 // a new part starts at its top
    update()
    el.addEventListener('scroll', update)
    return () => el.removeEventListener('scroll', update)
  }, [sub.id])

  const index = note.subChapters.findIndex((s) => s.id === sub.id)
  const atEnd = read >= 0.97
  const left = Math.max(0, needSecs - readSecs)
  const wait = finished ? null : !atEnd ? 'Scroll to the end of this part to finish it.'
    : left > 0 ? `Keep reading: about ${left >= 90 ? `${Math.ceil(left / 60)} min` : `${Math.max(5, Math.ceil(left / 5) * 5)} s`} more before you can finish this part.` : null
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
        {sub.blocks ? <Blocks blocks={sub.blocks} /> : sub.paragraphs.map((p, i) => <p key={i}>{p}</p>)}
      </div>
      <footer className="sheet-foot">
        <div className="foot-nav">
          <button className="btn btn-ghost sm" onClick={onPrev} disabled={!prevTitle} title={prevTitle ? `Previous: ${prevTitle}` : undefined}>‹ Previous</button>
          <span>Part {index + 1} of {note.subChapters.length} · {Math.round(read * 100)}% read</span>
          {wait && atEnd && <span id="finish-wait" className="finish-wait">{wait}</span>}
        </div>
        <div className="foot-actions">
          <button className="btn btn-ghost" onClick={onFinish} disabled={finished || Boolean(wait)} title={wait ?? undefined} aria-describedby={wait ? 'finish-wait' : undefined}>
            {finished ? 'Finished' : 'Mark as finished'}
          </button>
          <button className="btn btn-accent" onClick={onNext} disabled={!nextTitle} title={nextTitle ? `Next: ${nextTitle}` : undefined}>Next ›</button>
        </div>
      </footer>
    </article>
  )
}

/** A part of an uploaded note: subheadings, paragraphs, bullet lists and pictures, in the file's own order. */
function Blocks({ blocks }: { blocks: Block[] }) {
  const out: ReactNode[] = []
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i]
    if (b.image) out.push(<figure key={i} className="sheet-figure"><img src={b.image} alt="" loading="lazy" /></figure>)
    else if (b.heading) out.push((b.level ?? 3) <= 2 ? <h3 key={i}>{b.text}</h3> : <h4 key={i}>{b.text}</h4>)
    else if (b.list) {
      const items: Block[] = []
      while (i < blocks.length && blocks[i].list && !blocks[i].image) items.push(blocks[i++])
      i--
      out.push(<ul key={i}>{items.map((x, j) => <li key={j}>{x.text}</li>)}</ul>)
    } else out.push(<p key={i}>{b.text}</p>)
  }
  return <Fragment>{out}</Fragment>
}
