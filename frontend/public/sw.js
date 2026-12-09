// Offline support: the app shell is cached on install; everything else (built assets, fonts)
// is cached the first time it loads and served from the cache afterwards.
const CACHE = 'dearivy-v3'
const SHELL = ['./', './index.html', './manifest.webmanifest', './favicon.svg', './icon-192.png', './icon-512.png']

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()))
})
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()))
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
