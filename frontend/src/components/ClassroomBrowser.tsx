import { useEffect, useState } from 'react'
import { updateUser, type User } from '../data/authApi'
import { addMaterial, useLibrary } from '../data/library'
import { kindOf } from '../lib/extract'
import {
  canReadDrive, coursePosts, driveDownload, driveMeta, GoogleAuthError, googleExpired, isGoogleFormat, myCourses, renewGoogle, unsupportedGoogle,
  type Attachment, type Course, type Post,
} from '../lib/googleClassroom'
import { Chevron } from './Icons'

const postType = { assignment: 'Assignment', material: 'Material', announcement: 'Announcement' } as const
const shortDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })

/** The student's Classroom courses, what was posted in each, and an Import button for every Drive file. */
export function ClassroomBrowser({ user, setUser, onImported }: { user: User; setUser: (u: User) => void; onImported?: () => void }) {
  const link = user.google!
  const library = useLibrary()
  const [courses, setCourses] = useState<Course[] | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const [posts, setPosts] = useState<Record<string, Post[] | 'loading' | string>>({})
  const [err, setErr] = useState<string | null>(null)
  const [needAuth, setNeedAuth] = useState(() => googleExpired(link))
  const [renewing, setRenewing] = useState(false)
  const [busy, setBusy] = useState<Record<string, string>>({}) // attachment id → problem or 'importing'

  const expire = () => { setNeedAuth(true); setUser(updateUser(user.id, { google: { ...link, expiresAt: 0 } })) }
  const caught = (e: unknown) => { if (e instanceof GoogleAuthError) expire(); return (e as Error).message }

  useEffect(() => {
    if (needAuth) return
    let live = true
    myCourses(link.accessToken).then((cs) => { if (live) { setCourses(cs); setErr(null) } }).catch((e) => { if (live) setErr(caught(e)) })
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needAuth, link.accessToken])

  const renew = async () => {
    setRenewing(true); setErr(null)
    try { const l = await renewGoogle(link); setUser(updateUser(user.id, { google: l })); setPosts({}); setNeedAuth(false) } catch (e) { setErr((e as Error).message) } finally { setRenewing(false) }
  }

  const toggle = (c: Course) => {
    if (open === c.id) { setOpen(null); return }
    setOpen(c.id)
    if (posts[c.id] && typeof posts[c.id] !== 'string') return
    setPosts((p) => ({ ...p, [c.id]: 'loading' }))
    coursePosts(c.id, link.accessToken).then((ps) => setPosts((p) => ({ ...p, [c.id]: ps }))).catch((e) => setPosts((p) => ({ ...p, [c.id]: caught(e) })))
  }

  const imported = (a: Attachment) => library.find((m) => m.origin?.driveId === a.id && m.status !== 'failed')
  const importFile = async (a: Attachment, c: Course, p: Post) => {
    if (googleExpired(link)) { expire(); return }
    setBusy((b) => ({ ...b, [a.id]: 'importing' }))
    try {
      const meta = await driveMeta(a.id, link.accessToken)
      if (unsupportedGoogle(meta.mimeType)) throw new Error('Google Sheets, Forms and Drawings can’t be imported yet. Docs, Slides, PDFs, Word and PowerPoint files can.')
      const kind = isGoogleFormat(meta.mimeType) ? undefined : kindOf(meta.name, meta.mimeType)
      if (!isGoogleFormat(meta.mimeType) && !kind) throw new Error('DearIvy can’t read this kind of file yet.')
      const token = link.accessToken
      void addMaterial({
        name: meta.name, size: meta.size, mime: meta.mimeType, kind: kind ?? (meta.mimeType.endsWith('presentation') ? 'pptx' : 'docx'),
        source: 'classroom', topic: c.name, origin: { course: c.name, post: p.title, link: a.url, driveId: a.id },
        load: () => driveDownload(meta, token).catch((e) => { if (e instanceof GoogleAuthError) expire(); throw e }),
      })
      setBusy(({ [a.id]: _, ...b }) => b)
      onImported?.()
    } catch (e) { setBusy((b) => ({ ...b, [a.id]: caught(e) })) }
  }

  if (needAuth) {
    return (
      <div className="classroom">
        <p className="muted small">Google asks DearIvy to check in again every hour.</p>
        <button className="btn btn-google sm" disabled={renewing} onClick={() => void renew()}><GoogleLogo /> {renewing ? 'Waiting for Google…' : 'Continue with Google'}</button>
        {err && <p className="form-error" role="alert">{err}</p>}
      </div>
    )
  }

  return (
    <div className="classroom">
      {!canReadDrive(link) && <p className="form-error">DearIvy can list your courses but can’t open their files, because Drive access wasn’t allowed. Disconnect and connect again, leaving every box ticked.</p>}
      {err ? <p className="form-error" role="alert">{err}</p>
        : courses === null ? <p className="muted small">Loading your classes…</p>
          : !courses.length ? <p className="muted small">You aren’t in any active Google Classroom classes as a student.</p>
            : <p className="muted small">Open a class and import its files. They’re read into Notes & cards, Lecture, Review and Ivy’s chat.</p>}
      {courses && courses.length > 0 && (
        <ul className="course-list">
          {courses.map((c) => {
            const ps = posts[c.id]
            return (
              <li key={c.id} className={open === c.id ? 'open' : ''}>
                <button className="course-row" aria-expanded={open === c.id} onClick={() => toggle(c)}>
                  <span className="course-badge" aria-hidden="true">{c.name.trim()[0]?.toUpperCase()}</span>
                  <span className="note-text"><strong>{c.name}</strong><small>{[c.section, c.room].filter(Boolean).join(' · ') || 'Google Classroom'}</small></span>
                  <Chevron size={16} />
                </button>
                {open === c.id && (
                  <div className="course-body">
                    {ps === 'loading' || ps === undefined ? <p className="muted small">Loading what’s been posted…</p>
                      : typeof ps === 'string' ? <p className="form-error">{ps}</p>
                        : !ps.length ? <p className="muted small">Nothing with files has been posted in this class yet.</p>
                          : ps.map((p) => (
                            <div key={p.id} className="post">
                              <div className="post-head">
                                <small className="muted">{postType[p.type]} · {shortDate(p.when)}{p.due ? ` · due ${p.due}` : ''}</small>
                                <a href={p.link} target="_blank" rel="noreferrer" className="link-btn small">Open in Classroom</a>
                              </div>
                              <strong>{p.title}</strong>
                              <ul className="attachments">
                                {p.attachments.map((a) => {
                                  const done = imported(a)
                                  const state = busy[a.id]
                                  return (
                                    <li key={a.id}>
                                      {a.thumb ? <img src={a.thumb} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <span className="att-blank" aria-hidden="true">{a.kind === 'drive' ? 'DOC' : a.kind === 'youtube' ? '▶' : '↗'}</span>}
                                      <span className="att-title">{a.title}{state && state !== 'importing' && <small className="form-error">{state}</small>}</span>
                                      {a.kind !== 'drive' ? <a className="btn btn-ghost sm" href={a.url} target="_blank" rel="noreferrer">Open</a>
                                        : done ? <span className="muted small">{done.status === 'reading' ? 'Reading…' : 'Imported'}</span>
                                          : <button className="btn btn-accent sm" disabled={state === 'importing' || !canReadDrive(link)} onClick={() => void importFile(a, c, p)}>{state === 'importing' ? 'Importing…' : 'Import'}</button>}
                                    </li>
                                  )
                                })}
                              </ul>
                            </div>
                          ))}
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

export function GoogleLogo({ size = 18 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <path fill="#4285F4" d="M23.5 12.27c0-.85-.08-1.67-.22-2.45H12v4.64h6.45a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.57-5.17 3.57-8.81z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.96-1.07 7.94-2.9l-3.88-3.02c-1.07.72-2.45 1.15-4.06 1.15-3.13 0-5.78-2.11-6.72-4.95H1.27v3.11A12 12 0 0 0 12 24z" />
      <path fill="#FBBC05" d="M5.28 14.28a7.2 7.2 0 0 1 0-4.56V6.61H1.27a12 12 0 0 0 0 10.78l4.01-3.11z" />
      <path fill="#EA4335" d="M12 4.77c1.76 0 3.34.6 4.59 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.27 6.61l4.01 3.11C6.22 6.88 8.87 4.77 12 4.77z" />
    </svg>
  )
}
