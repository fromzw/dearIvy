// Keeps a logged-in student's learner model (learner.ts) with their account online, so mastery, tiers,
// card schedules and the review log are the same on every device they log in on.
//
// The model stays in this browser's local storage and works offline. Each change is uploaded shortly
// after it is made, naming the online copy it was built on. If another device saved in between, the
// server refuses (409), and this device fetches that copy, joins the two with mergeLearner() and saves
// again, so ratings made on both devices are all kept. A model the student already had in this browser
// before it was kept online is joined with the online one the first time they log in here.
// Sync runs on log-in, when the app comes back into view or online, and every minute while it is open.
import { currentUser, meRequest } from '../data/authApi'
import { learnerOwner, loadLearner, mergeLearner, onLearnerChange, replaceLearner, type LearnerState } from './learner'

const META = 'dearivy.learner.sync.v1.'
interface Meta { base: string; dirty: boolean } // base: the online copy this device last matched

function readMeta(id: string): Meta | null {
  try { return JSON.parse(localStorage.getItem(META + id) ?? 'null') as Meta | null } catch { return null }
}
function writeMeta(id: string, m: Meta) {
  try { localStorage.setItem(META + id, JSON.stringify(m)) } catch { /* storage full: synced again next time */ }
}
const signedInAs = (id: string) => id !== 'guest' && currentUser()?.id === id
const hasData = (s: LearnerState) => s.log.length > 0 || Object.keys(s.topics).length > 0 || s.shown.length > 0

let timer = 0
onLearnerChange((id) => {
  if (id === 'guest') return
  writeMeta(id, { base: readMeta(id)?.base ?? '', dirty: true })
  window.clearTimeout(timer)
  timer = window.setTimeout(() => void syncLearner(), 1500)
})

let running: Promise<void> | null = null
let again = false
/** Brings this device's learner model in step with the one saved online. */
export function syncLearner(): Promise<void> {
  if (running) { again = true; return running }
  running = (async () => {
    try {
      do { again = false; await syncOnce(learnerOwner()) } while (again)
    } catch { /* offline or the server is busy: tried again later */ } finally { running = null }
  })()
  return running
}

async function fetchOnline(id: string): Promise<{ updated: string | null; data: LearnerState | null } | null> {
  const r = await meRequest('/learner')
  if (!r || !r.ok || learnerOwner() !== id) return null
  const out = (await r.json().catch(() => null)) as { updated: string | null; data: LearnerState | null } | null
  return out && (out.data === null || out.data?.v === 1) ? out : null
}

async function syncOnce(id: string) {
  for (let tries = 0; tries < 3; tries++) {
    if (!signedInAs(id) || learnerOwner() !== id) return
    const online = await fetchOnline(id)
    if (!online) return
    const local = loadLearner(id)
    const meta = readMeta(id) ?? { base: '', dirty: hasData(local) }
    if (!meta.dirty) {
      // Nothing new here: take the online copy if it changed elsewhere.
      if (online.updated && online.data && online.updated !== meta.base) replaceLearner(id, online.data)
      writeMeta(id, { base: online.updated ?? '', dirty: false })
      return
    }
    const merged = online.data ? mergeLearner(local, online.data) : local
    const updated = new Date().toISOString()
    const r = await meRequest(`/learner?updated=${encodeURIComponent(updated)}&base=${encodeURIComponent(online.updated ?? '')}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(merged),
    })
    if (!r || learnerOwner() !== id) return
    if (r.status === 409) continue // another device saved in between: join with that copy too
    if (!r.ok) return
    const now = loadLearner(id)
    if (now === local) {
      replaceLearner(id, merged)
      writeMeta(id, { base: updated, dirty: false })
    } else {
      // A rating came in while uploading: keep it, and upload again.
      replaceLearner(id, mergeLearner(now, merged))
      writeMeta(id, { base: updated, dirty: true })
      again = true
    }
    return
  }
}

if (typeof window !== 'undefined') {
  const later = () => { if (document.visibilityState === 'visible') void syncLearner() }
  document.addEventListener('visibilitychange', later)
  window.addEventListener('online', later)
  window.setInterval(later, 60_000)
}
