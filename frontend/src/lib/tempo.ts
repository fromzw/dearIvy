/**
 * Finds a song's tempo from its name and artist, for Pulse (see lib/beat.ts). Three steps, best first:
 *  1. Deezer's public catalogue, which lists a BPM for many songs (no key needed).
 *  2. If it has none, DearIvy listens to Deezer's 30-second preview of the same song and measures
 *     the tempo itself (onset detection and autocorrelation over the drum hits).
 *  3. If neither works, an estimate from the artist's genres on Spotify and words in the title.
 * Results are remembered on this device, so each song is looked up once.
 */

export type TempoSource = 'catalogue' | 'listened' | 'estimate'
export interface Tempo { bpm: number; source: TempoSource }

const CACHE = 'dearivy.tempo.v1'
const cache: Record<string, Tempo> = (() => { try { return JSON.parse(localStorage.getItem(CACHE) ?? '{}') } catch { return {} } })()
const remember = (key: string, t: Tempo) => {
  cache[key] = t
  const keys = Object.keys(cache)
  if (keys.length > 400) delete cache[keys[0]]
  try { localStorage.setItem(CACHE, JSON.stringify(cache)) } catch { /* storage full: fine, it's only a cache */ }
}

/** "Song - Remastered 2011 (feat. X)" → "Song", so the catalogue search finds it. */
export function cleanTitle(name: string) {
  return name.replace(/\s*[([].*?(feat\.|ft\.|with |remaster|version|edit|mix|live|mono|stereo).*?[)\]]/gi, '')
    .replace(/\s+-\s+.*(remaster|version|edit|mix|live|mono|stereo).*$/i, '').trim()
}

let n = 0
/** Deezer's API has no CORS headers, but it answers JSONP, which a static site can use. */
function jsonp<T>(url: string, timeout = 6000): Promise<T> {
  return new Promise((resolve, reject) => {
    const cb = `__dearivyDz${Date.now()}${n++}`
    const s = document.createElement('script')
    const done = () => { delete (window as unknown as Record<string, unknown>)[cb]; s.remove(); clearTimeout(timer) }
    const timer = setTimeout(() => { done(); reject(new Error('timeout')) }, timeout)
    ;(window as unknown as Record<string, unknown>)[cb] = (data: T) => { done(); resolve(data) }
    s.onerror = () => { done(); reject(new Error('network')) }
    s.src = `${url}${url.includes('?') ? '&' : '?'}output=jsonp&callback=${cb}`
    document.head.appendChild(s)
  })
}

interface DzTrack { id: number; bpm?: number; preview?: string; title?: string; artist?: { name: string } }

async function deezer(title: string, artist: string): Promise<DzTrack | null> {
  const q = `artist:"${artist}" track:"${cleanTitle(title)}"`
  const r = await jsonp<{ data?: DzTrack[] }>(`https://api.deezer.com/search?q=${encodeURIComponent(q)}&limit=1`)
  const hit = r.data?.[0] ?? (await jsonp<{ data?: DzTrack[] }>(`https://api.deezer.com/search?q=${encodeURIComponent(`${artist} ${cleanTitle(title)}`)}&limit=1`)).data?.[0]
  if (!hit) return null
  const full = await jsonp<DzTrack>(`https://api.deezer.com/track/${hit.id}`)
  return { ...hit, ...full }
}

/** Keeps a tempo in the range people tap along to (a 70 bpm song felt in double time stays 70). */
const fold = (bpm: number) => { while (bpm > 180) bpm /= 2; while (bpm < 60) bpm *= 2; return Math.round(bpm * 10) / 10 }

/**
 * Measures tempo from audio. Two onset envelopes (rises in energy in the kick range and in the
 * snare and hat range) are added together, then each candidate tempo from 60 to 180 bpm is scored
 * by how well the onsets line up with themselves one, two, three and four beats later (a comb over
 * the autocorrelation), weighted gently towards ~100 bpm.
 */
export async function measureTempo(audio: ArrayBuffer): Promise<number | null> {
  const rate = 22050, hop = 256, win = 512
  const decoded = await new OfflineAudioContext(1, 1, rate).decodeAudioData(audio)
  const band = async (type: BiquadFilterType, freq: number) => {
    const off = new OfflineAudioContext(1, Math.ceil(decoded.duration * rate), rate)
    const src = off.createBufferSource(); src.buffer = decoded
    const f = off.createBiquadFilter(); f.type = type; f.frequency.value = freq
    src.connect(f).connect(off.destination); src.start()
    const x = (await off.startRendering()).getChannelData(0)
    const env: number[] = []
    for (let i = 0; i + win < x.length; i += hop) { let e = 0; for (let j = 0; j < win; j++) e += x[i + j] * x[i + j]; env.push(Math.log1p(1000 * Math.sqrt(e / win))) }
    const on = env.map((e, i) => Math.max(0, e - (env[i - 1] ?? e)))
    const max = Math.max(...on) || 1
    return on.map((v) => v / max)
  }
  const [low, high] = await Promise.all([band('lowpass', 200), band('highpass', 1500)])
  const onset = low.map((v, i) => v + 0.7 * (high[i] ?? 0))
  const mean = onset.reduce((a, b) => a + b, 0) / onset.length
  const o = onset.map((v) => v - mean)
  const fps = rate / hop
  const ac = (lag: number) => {
    const l0 = Math.floor(lag), frac = lag - l0
    let s = 0
    for (let i = 0; i + l0 + 1 < o.length; i++) s += o[i] * (o[i + l0] * (1 - frac) + o[i + l0 + 1] * frac)
    return s / (o.length - l0)
  }
  let best = -Infinity, bestBpm = 0
  for (let bpm = 60; bpm <= 180; bpm += 0.5) {
    const lag = (60 / bpm) * fps
    let s = 0
    for (let k = 1; k <= 4; k++) if (lag * k < o.length / 2) s += ac(lag * k) / (k === 1 ? 1 : 1.4)
    const w = Math.exp(-0.5 * (Math.log2(bpm / 100) / 1.1) ** 2)
    if (s * w > best) { best = s * w; bestBpm = bpm }
  }
  return bestBpm ? fold(bestBpm) : null
}

// Typical tempos by genre and by words in a title, for the last-resort estimate.
const GENRES: [RegExp, number][] = [
  [/drum and bass|dnb|jungle|liquid funk/, 174], [/dubstep|riddim/, 140], [/trance|hardstyle/, 138], [/techno/, 130],
  [/house|edm|electro|dance pop|eurodance/, 124], [/disco|funk|nu-disco/, 116], [/k-pop|j-pop|pop|synthpop|city pop/, 118],
  [/rock|indie|punk|alternative/, 122], [/metal/, 130], [/trap|drill/, 140], [/reggaeton|latin|dancehall/, 96],
  [/hip hop|rap|boom bap/, 90], [/lo-?fi|chillhop|jazz ?hop/, 78], [/r&b|rnb|soul|neo soul/, 72], [/afrobeats?|amapiano/, 108],
  [/bossa|samba/, 120], [/jazz|swing/, 120], [/country|folk|singer-songwriter/, 100], [/acoustic/, 96],
  [/ambient|new age|piano|classical|soundtrack|score|sleep|meditation/, 66], [/ballad|slow/, 70],
]

export function estimateTempo(title: string, genres: string[]): number {
  const t = title.toLowerCase()
  let bpm = 100
  const hay = `${genres.join(' | ')} | ${t}`.toLowerCase()
  for (const [re, v] of GENRES) if (re.test(hay)) { bpm = v; break }
  if (/slowed|reverb/.test(t)) bpm *= 0.85
  if (/sped up|nightcore/.test(t)) bpm *= 1.25
  return fold(bpm)
}

async function spotifyGenres(artistUri: string | undefined, token: string | undefined): Promise<string[]> {
  const id = artistUri?.split(':')[2]
  if (!id || !token) return []
  try {
    const r = await fetch(`https://api.spotify.com/v1/artists/${id}`, { headers: { Authorization: `Bearer ${token}` } })
    return r.ok ? ((await r.json()) as { genres?: string[] }).genres ?? [] : []
  } catch { return [] }
}

/** The tempo of a Spotify song, from its name and artist. Never throws; falls back to an estimate. */
export async function findTempo(key: string, title: string, artist: string, artistUri?: string, token?: string): Promise<Tempo> {
  if (cache[key]) return cache[key]
  let t: Tempo | null = null
  try {
    const dz = await deezer(title, artist)
    if (dz?.bpm && dz.bpm > 30) t = { bpm: fold(dz.bpm), source: 'catalogue' }
    else if (dz?.preview) {
      const bpm = await fetch(dz.preview).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject())).then(measureTempo)
      if (bpm) t = { bpm, source: 'listened' }
    }
  } catch { /* offline, blocked or not found: estimate below */ }
  if (t) { remember(key, t); return t }
  // Estimates aren't saved, so the song is looked up properly next time the catalogue is reachable.
  return { bpm: estimateTempo(title, await spotifyGenres(artistUri, token)), source: 'estimate' }
}
