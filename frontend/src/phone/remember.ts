/**
 * Remember this phone: after one scan, a phone and a laptop can keep a shared secret key, so the phone reconnects
 * later without scanning again. The key names a private "home" channel on the same relay as the live link
 * (see link.ts). Nothing is reused from the last session: when they meet on the home channel the laptop hands the
 * phone a brand-new pairing code, exactly like the one in its QR code, with its own channel and expiry.
 *
 * On the home channel:
 *   R          laptop: I'm open and waiting for a phone
 *   K          phone: I'm open, send me a code
 *   J|<code>   laptop: here is a fresh pairing code
 *   F          either side: this key was forgotten, so forget it too
 * Each side keeps its keys on its own device (localStorage), at most a few.
 */
import { RELAY } from './link'

const MAX = 3

export type Remembered = { key: string; name: string; added: number }
type Side = 'phones' | 'laptops'
const storeKey = (side: Side) => `dearivy.remembered.${side}`

export function loadRemembered(side: Side): Remembered[] {
  try {
    const list = JSON.parse(localStorage.getItem(storeKey(side)) ?? '[]') as Remembered[]
    return Array.isArray(list) ? list.filter((r) => typeof r?.key === 'string' && /^[0-9a-f]{32,64}$/.test(r.key)) : []
  } catch { return [] }
}
function save(side: Side, list: Remembered[]) {
  try { localStorage.setItem(storeKey(side), JSON.stringify(list.slice(0, MAX))) } catch { /* private mode */ }
}
export function addRemembered(side: Side, r: Remembered) {
  save(side, [r, ...loadRemembered(side).filter((x) => x.key !== r.key)])
}
export function forgetRemembered(side: Side, key: string, tell = true) {
  save(side, loadRemembered(side).filter((x) => x.key !== key))
  if (tell) post(key, 'F')
}

/** A new secret key, made on the laptop when the student chooses to remember the phone. */
export function newKey() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')
}

/** A short name for this phone, shown on the laptop's list. */
export function phoneName() {
  const ua = navigator.userAgent
  if (/iPhone/.test(ua)) return 'iPhone'
  if (/iPad/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return 'iPad'
  if (/Android/.test(ua)) return 'Android phone'
  return 'Phone'
}

const homeChannel = (key: string) => 'dearivy-home-' + key

export function post(key: string, body: string) {
  fetch(RELAY + homeChannel(key), { method: 'POST', body, keepalive: true }).catch(() => {})
}

export type HomeMessage = { kind: 'R' | 'K' | 'F' } | { kind: 'J'; code: string }

/** Listens on the home channel of every key given, and calls `on` with each message and the key it came on. */
export function listenHome(keys: string[], on: (key: string, m: HomeMessage) => void, onOpen?: (key: string) => void) {
  const sources = keys.map((key) => {
    const es = new EventSource(`${RELAY}${homeChannel(key)}/sse`)
    // The relay's stream reconnects every half minute; only the first opening counts.
    let opened = false
    es.onopen = () => { if (!opened) { opened = true; onOpen?.(key) } }
    es.onmessage = (m) => {
      try {
        const data = JSON.parse(m.data) as { event?: string; message?: string }
        if (data.event !== 'message' || !data.message) return
        const msg = data.message
        if (msg === 'R' || msg === 'K' || msg === 'F') on(key, { kind: msg })
        else if (msg.startsWith('J|')) on(key, { kind: 'J', code: msg.slice(2) })
      } catch { /* not ours */ }
    }
    return es
  })
  return () => sources.forEach((es) => es.close())
}
