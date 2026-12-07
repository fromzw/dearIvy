/**
 * Pairing without a server: the laptop's QR code carries the timer itself, so the phone can
 * count down on its own, offline. Format: DEARIVY1|<phase>|<end ms, or 0 if paused>|<seconds left>|<label>
 */
export type PairPayload = { phase: 'focus' | 'break'; end: number; seconds: number; label: string }

export function encodePair(p: PairPayload) {
  return ['DEARIVY1', p.phase, Math.round(p.end), Math.round(p.seconds), p.label.replace(/\|/g, ' ')].join('|')
}

/** Where phones open DearIvy. In a browser it is this site; the desktop app uses the published site. */
export const DEFAULT_PHONE_SITE = 'https://dearivy.netlify.app/'
export function phoneSite(custom?: string | null) {
  if (custom && /^https:\/\//.test(custom)) return custom.endsWith('/') ? custom : custom + '/'
  if (location.protocol === 'https:' || location.protocol === 'http:') return location.origin + location.pathname.replace(/[^/]*$/, '')
  return DEFAULT_PHONE_SITE
}

/** A link the phone's own camera can open: it lands straight on the timer. */
export function pairLink(p: PairPayload, site: string) {
  return `${site}?phone&pair=${encodeURIComponent(encodePair(p))}`
}

export function decodePair(text: string): PairPayload | null {
  // Accept a scanned link as well as the bare code.
  if (/^https?:\/\//.test(text)) {
    try { const inner = new URL(text).searchParams.get('pair'); if (inner) text = inner } catch { return null }
  }
  const parts = text.split('|')
  if (parts[0] !== 'DEARIVY1' || parts.length < 5) return null
  const seconds = Number(parts[3])
  const end = Number(parts[2])
  if (!Number.isFinite(seconds) || seconds <= 0 || !Number.isFinite(end)) return null
  return { phase: parts[1] === 'break' ? 'break' : 'focus', end, seconds, label: parts.slice(4).join(' ') }
}

/** Phones get the phone app: a coarse pointer and a short side under 500px. ?phone and ?desktop override. */
export function isPhone() {
  const q = new URLSearchParams(location.search)
  if (q.has('phone')) return true
  if (q.has('desktop')) return false
  const coarse = window.matchMedia('(pointer: coarse)').matches
  return coarse && Math.min(window.screen.width, window.screen.height) <= 500
}
