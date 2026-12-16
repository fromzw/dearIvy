import { useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react'
import { ClassroomBrowser, GoogleLogo } from '../components/ClassroomBrowser'
import { Back, Chevron, Close, Doc, Flag, Pen, Upload } from '../components/Icons'
import type { User } from '../data/authApi'
import { addOwnCard, dropCard, editCard, MY_NOTES, removeMaterial, renameMaterial, uploadFiles, useLibrary, useSyncNotice, type Material } from '../data/library'
import { ACCEPT, kindName } from '../lib/extract'
import { googleAvailability } from '../lib/googleClassroom'
import { LIMITS, TIERS, type Tier } from '../learning/cardRules'
import { noteStudy, readingOf, useLearner } from '../learning/learner'

const mins = (secs: number) => (secs < 60 ? `${Math.round(secs)} s` : secs < 3600 ? `${Math.round(secs / 60)} min` : `${Math.floor(secs / 3600)} h ${Math.round((secs % 3600) / 60)} min`)
const size = (b: number) => (b > 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`)

interface Props {
  user: User | null
  setUser: (u: User) => void
  onStudy: (m: Material) => void
  onLecture: (m: Material) => void
  onAccount: () => void
}

/**
 * Notes & cards (Figure 4.7): the student's uploaded and imported notes, their reading status, and editing
 * or removing cards. A logged-in student's notes are kept with their account, so they show on every device.
 */
export function NotesCards({ user, setUser, onStudy, onLecture, onAccount }: Props) {
  const library = useLibrary()
  const syncNotice = useSyncNotice()
  const [openId, setOpenId] = useState<string | null>(null)
  const [classroom, setClassroom] = useState(false)
  const [drag, setDrag] = useState(false)
  const [warn, setWarn] = useState<string | null>(null)
  const file = useRef<HTMLInputElement>(null)

  const upload = (files: FileList | File[]) => setWarn(uploadFiles(files))
  const onDrop = (e: DragEvent) => { e.preventDefault(); setDrag(false); if (e.dataTransfer.files.length) upload(e.dataTransfer.files) }

  const mine = library.find((m) => m.id === openId)
  if (mine) return <MaterialDetail m={mine} onBack={() => setOpenId(null)} onStudy={() => onStudy(mine)} onLecture={() => onLecture(mine)} />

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
      <p className="muted small upload-help">PDF, Word, PowerPoint, pictures of notes, or text. Drop files anywhere here. They’re read on this device and split into parts with study cards{user ? ', then saved to your account so they’re on every device you log in on' : ''}.</p>
      {!user && <p className="muted small upload-help">You’re looking around as a guest, so notes stay in this browser. <button className="link-btn" onClick={onAccount}>Log in or sign up</button> to keep them with your account.</p>}
      {syncNotice && <p className="form-error" role="status">{syncNotice}</p>}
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
      {!library.length && <p className="muted notes-empty">No notes yet. Upload your first file to start.</p>}
    </div>
  )
}

function MaterialDetail({ m, onBack, onStudy, onLecture }: { m: Material; onBack: () => void; onStudy: () => void; onLecture: () => void }) {
  const [editing, setEditing] = useState<number | null>(null)
  const [text, setText] = useState('')
  const [answer, setAnswer] = useState('')
  const [adding, setAdding] = useState(false)
  const [title, setTitle] = useState<string | null>(null)
  const [confirm, setConfirm] = useState(false)
  useEffect(() => setConfirm(false), [m.id])
  const failed = m.status === 'failed'
  const learner = useLearner()
  // Study on this note (O2): reading time per part and focus intervals spent on it.
  const subId = (i: number) => m.num * 100 + i
  const study = noteStudy(learner, m.num, m.sections.map((_, i) => subId(i)))
  const aiDone = m.aiParts?.length ?? 0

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
          <p className="small note-study">
            {m.read?.length ?? 0} of {m.sections.length} part{m.sections.length === 1 ? '' : 's'} finished · {mins(study.readSecs)} reading
            · {study.pomodoros} focus session{study.pomodoros === 1 ? '' : 's'}{study.pomodoros ? ` (${Math.round(study.focusMin)} min)` : ''}
          </p>
          <ul className="parts">
            {m.sections.map((s, i) => (
              <li key={i}>
                <span>{m.read?.includes(i) ? '✓ ' : ''}{s.title}</span>
                <span className="muted small">{s.paragraphs.join(' ').split(/\s+/).length} words · {mins(readingOf(learner, subId(i)))} read</span>
                <span className="muted small">{m.cards.filter((c) => c.section === i).length} cards</span>
              </li>
            ))}
          </ul>
          <p className="section-label">Study cards</p>
          <p className="muted small">
            {aiDone >= m.sections.length ? 'Written by DearIvy’s card writer and checked against your note.'
              : aiDone ? `DearIvy’s card writer has done ${aiDone} of ${m.sections.length} parts. The rest use quick cards drafted on this device until it gets to them.`
                : 'Quick cards drafted on this device. Log in and DearIvy’s card writer replaces them with cards at all five levels, checked against your note.'}
          </p>
          {adding ? <AddCard m={m} onClose={() => setAdding(false)} />
            : <button className="btn btn-ghost sm add-card" onClick={() => setAdding(true)}>+ Write your own card</button>}
          {!m.cards.length && <p className="muted small">No cards could be drafted from this file. You can still read it in Focus mode and ask Ivy about it.</p>}
          <ul className="card-list">
            {m.cards.map((c) => (
              <li key={c.id}>
                <small className="muted">Tier {c.tier} · {TIERS[c.tier]?.level} · {m.sections[c.section]?.title}</small>
                {editing === c.id ? (
                  <form onSubmit={(e) => { e.preventDefault(); if (text.trim() && answer.trim()) editCard(m.id, c.id, { question: text.trim(), answer: answer.trim() }); setEditing(null) }}>
                    <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} maxLength={LIMITS.question} autoFocus aria-label="Question" />
                    <textarea value={answer} onChange={(e) => setAnswer(e.target.value)} rows={2} maxLength={LIMITS.answer} aria-label="Answer" />
                    <button className="btn btn-accent sm">Save</button>
                    <button type="button" className="btn btn-ghost sm" onClick={() => setEditing(null)}>Cancel</button>
                  </form>
                ) : <>
                  <p>{c.question}</p>
                  <p className="muted small card-answer">{c.answer}</p>
                </>}
                <div className="card-tools">
                  {c.own && <small className="muted">Your card</small>}
                  <button className="link-btn" onClick={() => { setText(c.question); setAnswer(c.answer); setEditing(c.id) }}><Pen size={14} /> Edit</button>
                  <button className="link-btn" onClick={() => dropCard(m.id, c.id)}><Flag size={14} /> Remove</button>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
      <div className="panel-actions">
        {!failed && <button className="btn btn-accent" onClick={onStudy}>Study this note</button>}
        {!failed && m.sections.length > 0 && <button className="btn btn-ghost" onClick={onLecture}>Open in Lecture mode</button>}
        {confirm
          ? <><button className="btn btn-danger" onClick={() => { void removeMaterial(m.id); onBack() }}>Remove for good</button><button className="btn btn-ghost" onClick={() => setConfirm(false)}>Keep it</button></>
          : <button className="btn btn-ghost" onClick={() => setConfirm(true)}>Remove note</button>}
      </div>
    </div>
  )
}

/** A card the student writes for a part of the note (Section 4.8.1: origin STUDENT, no checks). */
function AddCard({ m, onClose }: { m: Material; onClose: () => void }) {
  const [section, setSection] = useState(0)
  const [tier, setTier] = useState<Tier>(1)
  const [q, setQ] = useState('')
  const [a, setA] = useState('')
  const [hint, setHint] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const save = (e: FormEvent) => {
    e.preventDefault()
    if (!q.trim() || !a.trim()) return setErr('Write a question and its answer.')
    if (!addOwnCard(m.id, { section, tier, question: q.trim(), answer: a.trim(), hint: hint.trim() || 'Think back to this part of your notes.' })) return setErr('This note has as many cards as it can hold. Remove a few first.')
    setQ(''); setA(''); setHint(''); setErr(null); onClose()
  }
  return (
    <form className="add-card-form" onSubmit={save}>
      <div className="field-row">
        <label className="field"><span>Part</span>
          <select value={section} onChange={(e) => setSection(Number(e.target.value))}>{m.sections.map((s, i) => <option key={i} value={i}>{s.title}</option>)}</select>
        </label>
        <label className="field"><span>Level</span>
          <select value={tier} onChange={(e) => setTier(Number(e.target.value) as Tier)}>
            {([1, 2, 3, 4, 5] as Tier[]).map((t) => <option key={t} value={t}>Tier {t} · {TIERS[t].level}</option>)}
          </select>
        </label>
      </div>
      <label className="field"><span>Question</span><textarea value={q} onChange={(e) => setQ(e.target.value)} rows={2} maxLength={LIMITS.question} autoFocus /></label>
      <label className="field"><span>Answer</span><textarea value={a} onChange={(e) => setA(e.target.value)} rows={2} maxLength={LIMITS.answer} /></label>
      <label className="field"><span>Hint (optional)</span><input value={hint} onChange={(e) => setHint(e.target.value)} maxLength={LIMITS.hint} /></label>
      {err && <p className="form-error" role="alert">{err}</p>}
      <div className="panel-actions">
        <button className="btn btn-accent sm">Add card</button>
        <button type="button" className="btn btn-ghost sm" onClick={onClose}>Cancel</button>
      </div>
    </form>
  )
}
