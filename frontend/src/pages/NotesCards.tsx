import { useEffect, useRef, useState } from 'react'
import { Back, Chevron, Doc, Flag, Pen, Upload } from '../components/Icons'
import { note as bioNote, type StudyCard } from '../data/mock'
import { notes as seed, type NoteRow } from '../data/sample'

const statusText = (n: NoteRow) =>
  n.status === 'splitting' ? 'Splitting into parts…' : n.status === 'making' ? 'Making cards…' : n.status === 'failed' ? 'Couldn’t read file' : n.reported ? `${n.reported} reported` : 'Ready'

/** Notes & cards (Figure 4.7): uploaded notes, their generation status, and editing or reporting cards. */
export function NotesCards({ onOpenNote }: { onOpenNote: () => void }) {
  const [rows, setRows] = useState<NoteRow[]>(seed)
  const [openId, setOpenId] = useState<number | null>(null)
  const file = useRef<HTMLInputElement>(null)
  const timers = useRef<number[]>([])
  useEffect(() => () => timers.current.forEach(clearTimeout), [])

  const upload = (name: string) => {
    const id = Date.now()
    const title = name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ')
    setRows((r) => [...r, { id, title, subChapters: 0, cards: 0, status: 'splitting', reported: 0, parts: [] }])
    const set = (patch: Partial<NoteRow>) => setRows((r) => r.map((n) => (n.id === id ? { ...n, ...patch } : n)))
    timers.current.push(window.setTimeout(() => set({ status: 'making', subChapters: 4 }), 1800))
    timers.current.push(window.setTimeout(() => set({ status: 'ready', cards: 12 }), 5000))
  }

  const open = rows.find((n) => n.id === openId)
  if (open) return <NoteDetail note={open} onBack={() => setOpenId(null)} onOpenNote={onOpenNote}
    onReport={() => setRows((r) => r.map((n) => (n.id === open.id ? { ...n, reported: n.reported + 1 } : n)))} />

  return (
    <>
      <ul className="note-list">
        {rows.map((n) => (
          <li key={n.id}>
            <button className="note-row" onClick={() => setOpenId(n.id)} disabled={n.status !== 'ready'}>
              <Doc size={20} />
              <span className="note-text">
                <strong>{n.title}</strong>
                <small>{n.subChapters ? `${n.subChapters} sub-chapters` : 'Reading file'}{n.cards ? ` · ${n.cards} cards` : ''}</small>
              </span>
              <span className={`status ${n.status}`}>{statusText(n)}</span>
              {n.status === 'ready' && <Chevron size={16} />}
            </button>
          </li>
        ))}
      </ul>
      <input ref={file} type="file" hidden accept=".pdf,.docx,.pptx,.txt,.md"
        onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f.name); e.target.value = '' }} />
      <div className="panel-actions">
        <button className="btn btn-accent" onClick={() => file.current?.click()}><Upload size={17} /> Upload a note</button>
        <span className="muted small">PDF, Word, PowerPoint or text. Cards are drafted for each sub-chapter and checked before you see them.</span>
      </div>
    </>
  )
}

function NoteDetail({ note, onBack, onOpenNote, onReport }: { note: NoteRow; onBack: () => void; onOpenNote: () => void; onReport: () => void }) {
  const isBio = note.id === 1
  const cards: StudyCard[] = isBio ? bioNote.subChapters.flatMap((s) => s.cards) : []
  const [edits, setEdits] = useState<Record<number, string>>({})
  const [editing, setEditing] = useState<number | null>(null)
  const [reported, setReported] = useState<Set<number>>(new Set())
  const parts = note.parts.length ? note.parts : Array.from({ length: note.subChapters }, (_, i) => ({ title: `Part ${i + 1}`, cards: Math.round(note.cards / note.subChapters), read: 0 }))

  return (
    <div className="note-detail">
      <button className="link-btn back" onClick={onBack}><Back size={16} /> All notes</button>
      <h3 className="display">{note.title}</h3>
      <ul className="parts">
        {parts.map((p, i) => (
          <li key={i}>
            <span>{p.title}</span>
            <span className="bar"><span style={{ width: `${p.read * 100}%` }} /></span>
            <span className="muted small">{Math.round(p.read * 100)}% read · {p.cards} cards</span>
          </li>
        ))}
      </ul>
      {isBio && (
        <>
          <p className="section-label">Cards in 2.1 Glycolysis</p>
          <ul className="card-list">
            {cards.map((c) => (
              <li key={c.id} className={reported.has(c.id) ? 'reported' : ''}>
                <small className="muted">Tier {c.tier}{reported.has(c.id) ? ' · reported, hidden until checked' : ''}</small>
                {editing === c.id ? (
                  <form onSubmit={(e) => { e.preventDefault(); setEditing(null) }}>
                    <textarea value={edits[c.id] ?? c.question} onChange={(e) => setEdits({ ...edits, [c.id]: e.target.value })} rows={2} autoFocus />
                    <button className="btn btn-accent sm">Save</button>
                  </form>
                ) : (
                  <p>{edits[c.id] ?? c.question}</p>
                )}
                <div className="card-tools">
                  <button className="link-btn" onClick={() => setEditing(c.id)}><Pen size={14} /> Edit</button>
                  <button className="link-btn" disabled={reported.has(c.id)} onClick={() => { setReported(new Set(reported).add(c.id)); onReport() }}><Flag size={14} /> Report</button>
                </div>
              </li>
            ))}
          </ul>
          <div className="panel-actions"><button className="btn btn-accent" onClick={onOpenNote}>Study this note</button></div>
        </>
      )}
    </div>
  )
}
