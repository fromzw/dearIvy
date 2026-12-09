/**
 * Pairing without a server: the laptop's QR code carries the timer itself, so the phone can
 * count down on its own. It also names the channel the phone uses to tell the laptop when the student leaves.
 * Every code has its own freshly made channel and an expiry time, so a code can't be mistaken for an older one.
 * Format: DEARIVY3|<phase>|<end ms, or 0 if paused>|<seconds left>|<channel>|<expires ms>|<label>
 * (older DEARIVY2 codes have no expiry and DEARIVY1 codes no channel; both are still read).
 */
export type PairPayload = { phase: 'focus' | 'break'; end: number; seconds: number; label: string; channel: string | null; expires?: number }

/** How long a pairing code stays valid before the laptop shows a new one. */
export const CODE_LIFE_MS = 120_000

export function encodePair(p: PairPayload) {
  return ['DEARIVY3', p.phase, Math.round(p.end), Math.round(p.seconds), p.channel ?? '', Math.round(p.expires ?? 0), p.label.replace(/\|/g, ' ')].join('|')
}

/** The code for the laptop's timer as it is now: a running timer is sent as its end time. */
export function pairPayload(t: { remaining: number; running: boolean; onBreak: boolean; label: string }, code: { channel: string; expires: number } | null): PairPayload {
  return {
    phase: t.onBreak ? 'break' : 'focus', end: t.running ? Date.now() + t.remaining * 1000 : 0, seconds: t.remaining, label: t.label,
    channel: code?.channel ?? null, expires: code?.expires ?? 0,
  }
}

/** True once a code's time is up. A little slack allows for a phone clock that runs slightly ahead. */
export function pairExpired(p: PairPayload, now = Date.now()) {
  return !!p.expires && now > p.expires + 15_000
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
  const version = ({ DEARIVY1: 1, DEARIVY2: 2, DEARIVY3: 3 } as Record<string, number>)[parts[0]]
  if (!version || parts.length < version + 4) return null
  const seconds = Number(parts[3])
  const end = Number(parts[2])
  if (!Number.isFinite(seconds) || seconds <= 0 || !Number.isFinite(end)) return null
  const channel = version >= 2 && /^dearivy-[0-9a-f]{16,64}$/.test(parts[4]) ? parts[4] : null
  const expires = version >= 3 ? Number(parts[5]) || 0 : 0
  return { phase: parts[1] === 'break' ? 'break' : 'focus', end, seconds, channel, expires, label: parts.slice(version + 2).join(' ') }
}

/** Phones get the phone app: a coarse pointer and a short side under 500px. ?phone and ?desktop override. */
export function isPhone() {
  const q = new URLSearchParams(location.search)
  if (q.has('phone')) return true
  if (q.has('desktop')) return false
  const coarse = window.matchMedia('(pointer: coarse)').matches
  return coarse && Math.min(window.screen.width, window.screen.height) <= 500
}
