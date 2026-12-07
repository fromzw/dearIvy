import { useEffect, useRef, useState, type DragEvent } from 'react'
import { ClassroomBrowser, GoogleLogo } from '../components/ClassroomBrowser'
import { Back, Chevron, Close, Doc, Flag, Pen, Upload } from '../components/Icons'
import type { User } from '../data/authApi'
import { addMaterial, dropCard, editCard, MY_NOTES, removeMaterial, renameMaterial, useLibrary, type Material } from '../data/library'
import { note as bioNote, type StudyCard } from '../data/mock'
import { notes as seed, type NoteRow } from '../data/sample'
import { ACCEPT, kindName, MAX_BYTES } from '../lib/extract'
import { googleAvailability } from '../lib/googleClassroom'

const statusText = (n: NoteRow) =>
  n.status === 'splitting' ? 'Splitting into parts…' : n.status === 'making' ? 'Making cards…' : n.status === 'failed' ? 'Couldn’t read file' : n.reported ? `${n.reported} reported` : 'Ready'

const size = (b: number) => (b > 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`)

interface Props {
  user: User | null
  setUser: (u: User) => void
  onOpenNote: () => void
  onStudy: (m: Material) => void
  onLecture: (m: Material) => void
  onAccount: () => void
}

/** Notes & cards (Figure 4.7): the student's uploaded and imported notes, their reading status, and editing or reporting cards. */
export function NotesCards({ user, setUser, onOpenNote, onStudy, onLecture, onAccount }: Props) {
  const [rows, setRows] = useState<NoteRow[]>(seed)
  const library = useLibrary()
  const [openId, setOpenId] = useState<number | string | null>(null)
  const [classroom, setClassroom] = useState(false)
  const [drag, setDrag] = useState(false)
  const [warn, setWarn] = useState<string | null>(null)
  const file = useRef<HTMLInputElement>(null)

  const upload = (files: FileList | File[]) => {
    const xs = [...files]
    const big = xs.filter((f) => f.size > MAX_BYTES)
    setWarn(big.length ? `${big.map((f) => f.name).join(', ')} ${big.length > 1 ? 'are' : 'is'} over 40 MB. Try splitting ${big.length > 1 ? 'them' : 'it'} into smaller files.` : null)
    xs.filter((f) => f.size <= MAX_BYTES).forEach((f) => void addMaterial({ name: f.name, size: f.size, mime: f.type, source: 'upload', load: f }))
  }
  const onDrop = (e: DragEvent) => { e.preventDefault(); setDrag(false); if (e.dataTransfer.files.length) upload(e.dataTransfer.files) }

  const mine = library.find((m) => m.id === openId)
  if (mine) return <MaterialDetail m={mine} onBack={() => setOpenId(null)} onStudy={() => onStudy(mine)} onLecture={() => onLecture(mine)} />
  const open = rows.find((n) => n.id === openId)
  if (open) return <NoteDetail note={open} onBack={() => setOpenId(null)} onOpenNote={onOpenNote}
    onReport={() => setRows((r) => r.map((n) => (n.id === open.id ? { ...n, reported: n.reported + 1 } : n)))} />

  const google = user?.google
  return (
    <div className={`notes-drop ${drag ? 'dragging' : ''}`} onDragOver={(e) => { e.preventDefault(); setDrag(true) }} onDragLeave={(e) => { if (e.currentTarget === e.target) setDrag(false) }} onDrop={onDrop}>
      <input ref={file} type="file" hidden multiple accept={ACCEPT}
        onChange={(e) => { if (e.target.files?.length) upload(e.target.files); e.target.value = '' }} />
      {warn && <p className="form-error" role="alert">{warn}</p>}
      <div className="panel-actions upload-actions">
        <button className="btn btn-accent" onClick={() => file.current?.click()}><Upload size={17} /> Upload notes</button>
        {googleAvailability() !== 'desktop' && (
          <button className="btn btn-ghost" aria-expanded={classroom} onClick={() => (google && user ? setClassroom(!classroom) : onAccount())}>
            <GoogleLogo size={16} /> {google ? (classroom ? 'Hide Google Classroom' : 'From Google Classroom') : 'Connect Google Classroom'}
          </button>
        )}
      </div>
      <p className="muted small upload-help">PDF, Word, PowerPoint, pictures of notes, or text. Drop files anywhere here. They’re read on this device and split into parts with study cards.</p>
      {classroom && google && user && <ClassroomBrowser user={user} setUser={setUser} />}
      {library.length > 0 && <p className="section-label">Your files</p>}
      {library.length > 0 && (
        <ul className="note-list">
          {library.map((m) => (
            <li key={m.id} className="note-item">
              <button className="note-row" onClick={() => setOpenId(m.id)} disabled={m.status === 'reading'}>
                {m.source === 'classroom' ? <span className="row-google"><GoogleLogo size={18} /></span> : <Doc size={20} />}
                <span className="note-text">
                  <strong>{m.title}</strong>
                  <small>{m.status === 'ready'
                    ? `${m.topic === MY_NOTES ? kindName[m.kind] : m.topic} · ${m.sections.length} part${m.sections.length === 1 ? '' : 's'}${m.slides.length ? ` · ${m.slides.length} slide${m.slides.length === 1 ? '' : 's'}` : ''} · ${m.cards.length} cards`
                    : m.status === 'failed' ? m.error : `${kindName[m.kind]} · ${size(m.size)}`}</small>
                </span>
                <span className={`status ${m.status === 'reading' ? 'making' : m.status}`}>{m.status === 'reading' ? (m.step ?? 'Reading…') : m.status === 'failed' ? 'Couldn’t read file' : 'Ready'}</span>
                {m.status === 'ready' && <Chevron size={16} />}
              </button>
              {m.status === 'failed' && <button className="icon-btn sm row-remove" aria-label={`Remove ${m.title}`} onClick={() => void removeMaterial(m.id)}><Close size={15} /></button>}
            </li>
          ))}
        </ul>
      )}
      <p className="section-label">{library.length ? 'Sample notes' : 'Your notes'}</p>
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
    </div>
  )
}

function MaterialDetail({ m, onBack, onStudy, onLecture }: { m: Material; onBack: () => void; onStudy: () => void; onLecture: () => void }) {
  const [editing, setEditing] = useState<number | null>(null)
  const [text, setText] = useState('')
  const [title, setTitle] = useState<string | null>(null)
  const [confirm, setConfirm] = useState(false)
  useEffect(() => setConfirm(false), [m.id])
  const failed = m.status === 'failed'

  return (
    <div className="note-detail">
      <button className="link-btn back" onClick={onBack}><Back size={16} /> All notes</button>
      {title === null ? (
        <h3 className="display">{m.title} <button className="link-btn small" onClick={() => setTitle(m.title)}><Pen size={14} /> Rename</button></h3>
      ) : (
        <form className="rename" onSubmit={(e) => { e.preventDefault(); if (title.trim()) renameMaterial(m.id, title.trim()); setTitle(null) }}>
          <input value={title} onChange={(e) => setTitle(e.target.value)} autoFocus aria-label="Note name" maxLength={120} />
          <button className="btn btn-accent sm">Save</button>
          <button type="button" className="btn btn-ghost sm" onClick={() => setTitle(null)}>Cancel</button>
        </form>
      )}
      <p className="muted small">
        {m.source === 'classroom' && m.origin ? <>From Google Classroom · {m.origin.course} · {m.origin.post}{m.origin.link && <> · <a href={m.origin.link} target="_blank" rel="noreferrer">Open in Drive</a></>}</>
          : <>Uploaded {new Date(m.addedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'long' })} · {kindName[m.kind]} · {m.fileName}</>}
      </p>
      {failed && <p className="form-error">{m.error}</p>}
      {m.image && <img className="note-image" src={m.image} alt={`Your picture: ${m.title}`} />}
      {!failed && (
        <>
          <ul className="parts">
            {m.sections.map((s, i) => (
              <li key={i}>
                <span>{s.title}</span>
                <span className="muted small">{s.paragraphs.join(' ').split(/\s+/).length} words</span>
                <span className="muted small">{m.cards.filter((c) => c.section === i).length} cards</span>
              </li>
            ))}
          </ul>
          <p className="section-label">Cards drafted from this note</p>
          {!m.cards.length && <p className="muted small">No cards could be drafted from this file. You can still read it in Focus mode and ask Ivy about it.</p>}
          <ul className="card-list">
            {m.cards.map((c) => (
              <li key={c.id}>
                <small className="muted">Tier {c.tier} · {m.sections[c.section]?.title}</small>
                {editing === c.id ? (
                  <form onSubmit={(e) => { e.preventDefault(); if (text.trim()) editCard(m.id, c.id, text.trim()); setEditing(null) }}>
                    <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} autoFocus />
                    <button className="btn btn-accent sm">Save</button>
                  </form>
                ) : <p>{c.question}</p>}
                <p className="muted small card-answer">{c.answer}</p>
                <div className="card-tools">
                  <button className="link-btn" onClick={() => { setText(c.question); setEditing(c.id) }}><Pen size={14} /> Edit</button>
                  <button className="link-btn" onClick={() => dropCard(m.id, c.id)}><Flag size={14} /> Remove</button>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
      <div className="panel-actions">
        {!failed && <button className="btn btn-accent" onClick={onStudy}>Study this note</button>}
        {!failed && m.slides.length > 0 && <button className="btn btn-ghost" onClick={onLecture}>Open in Lecture mode</button>}
        {confirm
          ? <><button className="btn btn-danger" onClick={() => { void removeMaterial(m.id); onBack() }}>Remove for good</button><button className="btn btn-ghost" onClick={() => setConfirm(false)}>Keep it</button></>
          : <button className="btn btn-ghost" onClick={() => setConfirm(true)}>Remove note</button>}
      </div>
    </div>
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
