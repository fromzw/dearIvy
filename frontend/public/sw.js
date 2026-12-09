// Offline support: the app shell is cached on install; everything else (built assets, fonts)
// is cached the first time it loads and served from the cache afterwards.
const CACHE = 'dearivy-v4'
const SHELL = ['./', './index.html', './manifest.webmanifest', './favicon.svg', './icon-192.png', './icon-512.png']

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()))
})
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== 'dearivy-reminder').map((k) => caches.delete(k)))).then(() => self.clients.claim()))
})
self.addEventListener('fetch', (e) => {
  const req = e.request
  if (req.method !== 'GET') return
  // Other sites are left alone: above all the phone link's relay, whose live streams must never be cached or held
  // open here (a cached stream replays old messages, and held ones stop the laptop's goodbye reaching the phone).
  if (new URL(req.url).origin !== self.location.origin) return
  // Signed-in API calls (Spotify, Google) always go to the network, so playlists and classes are never stale or shared.
  if (req.headers.has('authorization') || /(^|\.)(spotify\.com|scdn\.co|google\.com|googleapis\.com|googleusercontent\.com)$/.test(new URL(req.url).hostname)) return
  // DearIvy's own API is never cached either.
  if (new URL(req.url).pathname.startsWith('/api/')) return
  // Pages: network first so updates arrive, cache when offline.
  if (req.mode === 'navigate') {
    // Standalone pages (privacy, terms) are fetched as they are and never stand in for the app.
    if (/^\/(privacy|terms)(\.html)?$/.test(new URL(req.url).pathname)) return
    e.respondWith(fetch(req).then((res) => { caches.open(CACHE).then((c) => c.put('./index.html', res.clone())); return res }).catch(() => caches.match('./index.html')))
    return
  }
  e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => {
    if (res.ok || res.type === 'opaque') caches.open(CACHE).then((c) => c.put(req, res.clone()))
    return res
  })))
})

// Review reminders with DearIvy closed (src/hooks/useReviewReminder.ts). The app leaves the review dates of the
// student's cards in a small cache entry; when the browser wakes this worker (Periodic Background Sync, for an
// installed app), it counts the cards due and reminds the student once a day, after the time they picked.
const REMINDER_CACHE = 'dearivy-reminder'
const REMINDER_ENTRY = '/__reminder'
const day = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

async function remindReviews() {
  const c = await caches.open(REMINDER_CACHE)
  const hit = await c.match(REMINDER_ENTRY)
  if (!hit) return
  const r = await hit.json().catch(() => null)
  if (!r || !r.on || !Array.isArray(r.due)) return
  const now = new Date()
  const [h, m] = String(r.at || '19:00').split(':').map(Number)
  if (r.last === day(now) || now.getHours() * 60 + now.getMinutes() < h * 60 + (m || 0)) return
  const due = r.due.filter((t) => typeof t === 'number' && t <= now.getTime()).length
  if (!due) return
  // An open DearIvy window reminds the student itself.
  const open = await self.clients.matchAll({ type: 'window' })
  if (open.some((w) => w.visibilityState === 'visible')) return
  await c.put(REMINDER_ENTRY, new Response(JSON.stringify({ ...r, last: day(now) }), { headers: { 'Content-Type': 'application/json' } }))
  await self.registration.showNotification('DearIvy', {
    body: `${due} card${due === 1 ? ' is' : 's are'} due for review today. A few minutes now keeps them fresh.`,
    icon: 'icon-192.png', tag: 'dearivy-reviews', data: { open: './?open=review' },
  })
}
self.addEventListener('periodicsync', (e) => {
  if (e.tag === 'dearivy-reviews') e.waitUntil(remindReviews())
})
// Clicking a reminder opens DearIvy (or brings an open window forward) where it points.
self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  const target = e.notification.data && e.notification.data.open
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((ws) => {
    const w = ws[0]
    if (w) return w.focus().then((f) => (target && f ? f.navigate(target) : f))
    return self.clients.openWindow(target || './')
  }))
})
