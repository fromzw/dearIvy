/**
 * Pairing without a server: the laptop's QR code carries the timer itself, so the phone can
 * count down on its own. It also names the channel the phone uses to tell the laptop when the student leaves.
 * Format: DEARIVY2|<phase>|<end ms, or 0 if paused>|<seconds left>|<channel>|<label>
 * (older DEARIVY1 codes have no channel and are still read).
 */
export type PairPayload = { phase: 'focus' | 'break'; end: number; seconds: number; label: string; channel: string | null }

export function encodePair(p: PairPayload) {
  return ['DEARIVY2', p.phase, Math.round(p.end), Math.round(p.seconds), p.channel ?? '', p.label.replace(/\|/g, ' ')].join('|')
}

/** Where phones open DearIvy. In a browser it is this site; the desktop app uses the published site. */
export const DEFAULT_PHONE_SITE = 'https://dearivy.site/'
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
  const v2 = parts[0] === 'DEARIVY2'
  if (!(v2 || parts[0] === 'DEARIVY1') || parts.length < (v2 ? 6 : 5)) return null
  const seconds = Number(parts[3])
  const end = Number(parts[2])
  if (!Number.isFinite(seconds) || seconds <= 0 || !Number.isFinite(end)) return null
  const channel = v2 && /^dearivy-[0-9a-f]{16,64}$/.test(parts[4]) ? parts[4] : null
  return { phase: parts[1] === 'break' ? 'break' : 'focus', end, seconds, channel, label: parts.slice(v2 ? 5 : 4).join(' ') }
}

/** Phones get the phone app: a coarse pointer and a short side under 500px. ?phone and ?desktop override. */
export function isPhone() {
  const q = new URLSearchParams(location.search)
  if (q.has('phone')) return true
  if (q.has('desktop')) return false
  const coarse = window.matchMedia('(pointer: coarse)').matches
  return coarse && Math.min(window.screen.width, window.screen.height) <= 500
}
