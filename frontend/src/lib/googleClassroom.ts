// Google Classroom: the student signs in with Google in a pop-up (Google Identity Services token
// model, so no client secret is needed and everything runs in the browser). DearIvy then reads their
// courses, the coursework, materials and announcements in each, and downloads the Drive files attached
// to them so they can be read like an upload. All access is read-only.
//
// It needs the Client ID of a "Web application" OAuth client in Google Cloud, with this page's origin
// (https://dearivy.site, http://localhost:5173 …) listed under Authorised JavaScript origins.
import type { FileKind } from './extract'
import { GOOGLE_WEB_CLIENT_ID } from '../data/providers'

export interface GoogleLink {
  email: string
  name: string
  picture: string | null
  accessToken: string
  expiresAt: number // ms since epoch
  connectedAt: string
  scopes: string
}

// The DearIvy app's Client ID. It is public by design (there is no secret); VITE_GOOGLE_CLIENT_ID overrides it.
export const GOOGLE_CLIENT_ID = (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim() || GOOGLE_WEB_CLIENT_ID

const S = 'https://www.googleapis.com/auth/'
export const GOOGLE_SCOPES = [
  'openid', 'email', 'profile',
  `${S}classroom.courses.readonly`,
  `${S}classroom.coursework.me.readonly`,
  `${S}classroom.courseworkmaterials.readonly`,
  `${S}classroom.announcements.readonly`,
  `${S}drive.readonly`,
].join(' ')

export type GoogleAvailability = 'ready' | 'no-client-id' | 'desktop'
export function googleAvailability(): GoogleAvailability {
  if (!/^https?:$/.test(location.protocol) || location.hostname === 'tauri.localhost') return 'desktop'
  return GOOGLE_CLIENT_ID ? 'ready' : 'no-client-id'
}

// ---------- signing in (Google Identity Services) ----------

interface TokenResponse { access_token: string; expires_in: number; scope: string; error?: string; error_description?: string }
interface TokenClient { requestAccessToken: (o?: { prompt?: string; login_hint?: string }) => void }
interface Gis {
  accounts: { oauth2: {
    initTokenClient: (c: { client_id: string; scope: string; include_granted_scopes?: boolean; callback: (r: TokenResponse) => void; error_callback?: (e: { type: string }) => void }) => TokenClient
    revoke: (token: string, done?: () => void) => void
  } }
}
declare global { interface Window { google?: Gis } }

let gis: Promise<Gis> | null = null
function loadGis(): Promise<Gis> {
  gis ??= new Promise((res, rej) => {
    if (window.google?.accounts?.oauth2) { res(window.google); return }
    const s = Object.assign(document.createElement('script'), { src: 'https://accounts.google.com/gsi/client', async: true })
    s.onload = () => (window.google ? res(window.google) : rej(new Error('Google sign-in could not load.')))
    s.onerror = () => { gis = null; rej(new Error('Google sign-in could not load. Check your connection, or turn off a blocker for accounts.google.com.')) }
    document.head.appendChild(s)
  })
  return gis
}

/** Load the sign-in script early, so the pop-up opens straight from the click (browsers block late pop-ups). */
export const preloadGoogle = () => { if (googleAvailability() === 'ready') void loadGis().catch(() => {}) }

function requestToken(prompt: string, hint?: string): Promise<TokenResponse> {
  return loadGis().then((g) => new Promise<TokenResponse>((res, rej) => {
    const client = g.accounts.oauth2.initTokenClient({
      client_id: GOOGLE_CLIENT_ID, scope: GOOGLE_SCOPES, include_granted_scopes: true,
      callback: (r) => (r.error ? rej(new Error(r.error === 'access_denied' ? 'Google Classroom wasn’t connected because access was declined.' : 'Google couldn’t complete the sign-in.')) : res(r)),
      error_callback: (e) => rej(new Error(e.type === 'popup_closed' ? 'The Google window was closed before signing in finished.'
        : e.type === 'popup_failed_to_open' ? 'Your browser blocked the Google sign-in window. Allow pop-ups for this site and try again.' : 'Google couldn’t complete the sign-in.')),
    })
    client.requestAccessToken({ prompt, login_hint: hint })
  }))
}

const has = (scope: string, s: string) => scope.split(' ').includes(s)

/** Signing in to DearIvy with Google: asks only for the name, email and photo, and returns an access token for the server to check. */
export function googleSignInToken(clientId: string): Promise<string> {
  return loadGis().then((g) => new Promise<string>((res, rej) => {
    const client = g.accounts.oauth2.initTokenClient({
      client_id: clientId, scope: 'openid email profile',
      callback: (r) => (r.error ? rej(new Error(r.error === 'access_denied' ? 'Google sign-in was cancelled.' : 'Google couldn’t complete the sign-in.')) : res(r.access_token)),
      error_callback: (e) => rej(new Error(e.type === 'popup_closed' ? 'The Google window was closed before signing in finished.'
        : e.type === 'popup_failed_to_open' ? 'Your browser blocked the Google sign-in window. Allow pop-ups for this site and try again.' : 'Google couldn’t complete the sign-in.')),
    })
    client.requestAccessToken({ prompt: 'select_account' })
  }))
}

export const preloadGoogleScript = () => { void loadGis().catch(() => {}) }

/** Opens Google's consent pop-up and returns the new link. Must run from a click. */
export async function connectGoogle(): Promise<GoogleLink> {
  const t = await requestToken('consent')
  if (!has(t.scope, `${S}classroom.courses.readonly`)) throw new Error('DearIvy needs permission to see your Classroom courses. Connect again and leave every box ticked.')
  const me = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', { headers: { Authorization: `Bearer ${t.access_token}` } })
    .then((r) => (r.ok ? r.json() : {})) as { email?: string; name?: string; picture?: string }
  return {
    email: me.email ?? '', name: me.name || me.email || 'Google account', picture: me.picture ?? null,
    accessToken: t.access_token, expiresAt: Date.now() + t.expires_in * 1000, connectedAt: new Date().toISOString(), scopes: t.scope,
  }
}

/** Google gives no refresh token to browser apps, so after an hour a click asks Google again (usually without a prompt). */
export async function renewGoogle(link: GoogleLink): Promise<GoogleLink> {
  const t = await requestToken('', link.email || undefined)
  return { ...link, accessToken: t.access_token, expiresAt: Date.now() + t.expires_in * 1000, scopes: t.scope }
}

export const googleExpired = (link: GoogleLink) => link.expiresAt - Date.now() < 60_000
export const canReadDrive = (link: GoogleLink) => has(link.scopes, `${S}drive.readonly`)

export function disconnectGoogle(link: GoogleLink) {
  if (window.google?.accounts?.oauth2) window.google.accounts.oauth2.revoke(link.accessToken)
  else void fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(link.accessToken)}`, { method: 'POST' }).catch(() => {})
}

// ---------- Classroom ----------

export class GoogleAuthError extends Error {}

async function api<T>(url: string, token: string): Promise<T> {
  const r = await fetch(url, { headers: { Authorization: `Bearer ${token}` } })
  if (r.status === 401) throw new GoogleAuthError('Your Google sign-in has expired. Continue with Google to carry on.')
  if (r.status === 403) {
    const body = await r.json().catch(() => ({})) as { error?: { message?: string; status?: string; details?: { reason?: string }[] } }
    const why = body.error?.details?.[0]?.reason ?? body.error?.status ?? ''
    if (/SERVICE_DISABLED|accessNotConfigured/i.test(why + (body.error?.message ?? ''))) throw new Error('The Classroom or Drive API isn’t switched on in DearIvy’s Google Cloud project yet.')
    if (/insufficient|SCOPE/i.test(why + (body.error?.message ?? ''))) throw new GoogleAuthError('DearIvy is missing a permission. Disconnect and connect again, leaving every box ticked.')
    throw new Error('Google refused access to this. Your school may have turned off Classroom access for outside apps.')
  }
  if (r.status === 404) throw new Error('That item no longer exists in Google Classroom.')
  if (!r.ok) throw new Error('Google Classroom could not be reached. Please try again.')
  return r.json() as Promise<T>
}

async function pages<T>(url: string, key: string, token: string, max = 4): Promise<T[]> {
  const out: T[] = []
  let next = ''
  for (let i = 0; i < max; i++) {
    const r = await api<Record<string, unknown> & { nextPageToken?: string }>(`${url}${url.includes('?') ? '&' : '?'}pageSize=100${next ? `&pageToken=${next}` : ''}`, token)
    out.push(...((r[key] as T[] | undefined) ?? []))
    if (!r.nextPageToken) break
    next = encodeURIComponent(r.nextPageToken)
  }
  return out
}

const CR = 'https://classroom.googleapis.com/v1'

export interface Course { id: string; name: string; section: string; room: string; link: string }

export async function myCourses(token: string): Promise<Course[]> {
  const xs = await pages<{ id: string; name: string; section?: string; room?: string; alternateLink: string; courseState: string }>(`${CR}/courses?studentId=me&courseStates=ACTIVE`, 'courses', token)
  return xs.map((c) => ({ id: c.id, name: c.name, section: c.section ?? '', room: c.room ?? '', link: c.alternateLink }))
}

export interface Attachment {
  kind: 'drive' | 'link' | 'youtube' | 'form'
  id: string
  title: string
  url: string
  thumb?: string
}
export interface Post {
  id: string
  type: 'assignment' | 'material' | 'announcement'
  title: string
  text: string
  when: string
  link: string
  due?: string
  attachments: Attachment[]
}

interface RawMaterial {
  driveFile?: { driveFile: { id: string; title?: string; alternateLink: string; thumbnailUrl?: string } }
  youtubeVideo?: { id: string; title?: string; alternateLink: string; thumbnailUrl?: string }
  link?: { url: string; title?: string; thumbnailUrl?: string }
  form?: { formUrl: string; title?: string; thumbnailUrl?: string }
}
const toAttachments = (ms: RawMaterial[] | undefined): Attachment[] => (ms ?? []).map((m): Attachment | null =>
  m.driveFile ? { kind: 'drive', id: m.driveFile.driveFile.id, title: m.driveFile.driveFile.title ?? 'Drive file', url: m.driveFile.driveFile.alternateLink, thumb: m.driveFile.driveFile.thumbnailUrl }
    : m.youtubeVideo ? { kind: 'youtube', id: m.youtubeVideo.id, title: m.youtubeVideo.title ?? 'YouTube video', url: m.youtubeVideo.alternateLink, thumb: m.youtubeVideo.thumbnailUrl }
      : m.link ? { kind: 'link', id: m.link.url, title: m.link.title ?? m.link.url, url: m.link.url, thumb: m.link.thumbnailUrl }
        : m.form ? { kind: 'form', id: m.form.formUrl, title: m.form.title ?? 'Google Form', url: m.form.formUrl, thumb: m.form.thumbnailUrl } : null,
).filter((x): x is Attachment => !!x)

const dueText = (d?: { year: number; month: number; day: number }) => d ? new Date(d.year, d.month - 1, d.day).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : undefined

/** Everything posted in a course that can hold files, newest first. Sections a school has hidden are skipped. */
export async function coursePosts(courseId: string, token: string): Promise<Post[]> {
  const soft = <T,>(p: Promise<T[]>) => p.catch((e) => { if (e instanceof GoogleAuthError) throw e; return [] as T[] })
  type W = { id: string; title?: string; description?: string; materials?: RawMaterial[]; updateTime: string; alternateLink: string; dueDate?: { year: number; month: number; day: number } }
  type A = { id: string; text?: string; materials?: RawMaterial[]; updateTime: string; alternateLink: string }
  const [work, mats, notes] = await Promise.all([
    soft(pages<W>(`${CR}/courses/${courseId}/courseWork?orderBy=updateTime%20desc`, 'courseWork', token, 2)),
    soft(pages<W>(`${CR}/courses/${courseId}/courseWorkMaterials?orderBy=updateTime%20desc`, 'courseWorkMaterial', token, 2)),
    soft(pages<A>(`${CR}/courses/${courseId}/announcements?orderBy=updateTime%20desc`, 'announcements', token, 1)),
  ])
  const posts: Post[] = [
    ...work.map((w): Post => ({ id: w.id, type: 'assignment', title: w.title || 'Assignment', text: w.description ?? '', when: w.updateTime, link: w.alternateLink, due: dueText(w.dueDate), attachments: toAttachments(w.materials) })),
    ...mats.map((w): Post => ({ id: w.id, type: 'material', title: w.title || 'Material', text: w.description ?? '', when: w.updateTime, link: w.alternateLink, attachments: toAttachments(w.materials) })),
    ...notes.map((a): Post => ({ id: a.id, type: 'announcement', title: (a.text ?? 'Announcement').split('\n')[0].slice(0, 90), text: a.text ?? '', when: a.updateTime, link: a.alternateLink, attachments: toAttachments(a.materials) })),
  ]
  return posts.filter((p) => p.attachments.length || p.text.length > 120).sort((a, b) => b.when.localeCompare(a.when))
}

// ---------- Drive files ----------

const DRIVE = 'https://www.googleapis.com/drive/v3/files'
// Google's own formats are exported to Office files, which keep headings and slide titles.
const exportAs: Record<string, { mime: string; kind: FileKind }> = {
  'application/vnd.google-apps.document': { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', kind: 'docx' },
  'application/vnd.google-apps.presentation': { mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', kind: 'pptx' },
}

export interface DriveMeta { id: string; name: string; mimeType: string; size: number }

export async function driveMeta(id: string, token: string): Promise<DriveMeta> {
  const m = await api<{ id: string; name: string; mimeType: string; size?: string }>(`${DRIVE}/${encodeURIComponent(id)}?fields=id,name,mimeType,size&supportsAllDrives=true`, token)
  return { ...m, size: Number(m.size ?? 0) }
}

/** The file's bytes, exporting Google Docs and Slides to Word and PowerPoint on the way. */
export async function driveDownload(meta: DriveMeta, token: string): Promise<{ blob: Blob; kind?: FileKind }> {
  const ex = exportAs[meta.mimeType]
  const url = ex ? `${DRIVE}/${encodeURIComponent(meta.id)}/export?mimeType=${encodeURIComponent(ex.mime)}` : `${DRIVE}/${encodeURIComponent(meta.id)}?alt=media&supportsAllDrives=true`
  const r = await fetch(url, { headers: { Authorization: `Bearer ${token}` } })
  if (r.status === 401) throw new GoogleAuthError('Your Google sign-in has expired. Continue with Google and import it again.')
  if (r.status === 403) {
    const body = await r.text()
    if (/exportSizeLimitExceeded/.test(body)) throw new Error('This file is too large for Google to export. Download it from Drive and upload it here instead.')
    if (/cannotDownload|download/i.test(body)) throw new Error('Your teacher has turned off downloading for this file, so DearIvy can’t read it.')
    throw new Error('Google refused access to this file. Ask your teacher to share it with you.')
  }
  if (!r.ok) throw new Error('The file could not be downloaded from Google Drive.')
  return { blob: await r.blob(), kind: ex?.kind }
}

export const isGoogleFormat = (mime: string) => mime in exportAs
export const unsupportedGoogle = (mime: string) => mime.startsWith('application/vnd.google-apps.') && !(mime in exportAs)
