/**
 * The live link between a paired phone and the laptop. Both sides post short messages to a private, randomly named
 * channel on DearIvy's own relay (functions/lib/relay.ts) and listen on the same channel.
 * No names or notes are sent: only the timer's state and these words.
 *
 * Phone to laptop:
 *   hello   the phone opened the timer (the laptop answers with its state)
 *   away    the page was hidden or closed (the laptop waits out the grace period, since a frozen phone can't say more)
 *   back    the page came back within the grace period
 *   locked  the page was hidden because the screen was locked, which doesn't count as leaving
 *   reset   the phone reset the interval because the student left
 *   restart the student restarted the interval on the phone
 *   end     the student ended the session on the phone
 *   unpair  the phone left to pair again
 *   A|<name> the phone saved the key it was sent to be remembered, and says what kind of phone it is
 * Laptop to phone: S|{timer state}, whenever the timer starts, pauses, resets or changes phase, and
 *   gone    the laptop page was refreshed or closed, the code expired, or the phone was unpaired, so the phone
 *           unpairs and needs a new code (a remembered phone reconnects by itself)
 *   unpaired the student unpaired the phone on the laptop, so the phone unpairs and doesn't reconnect by itself
 *   ended   the student ended the session on the laptop: the phone unpairs and doesn't reconnect by itself, so the
 *           timer stays locked until the phone is paired again (a remembered phone with Reconnect, others by scanning)
 *   left    the phone was away from its timer for longer than AWAY_UNPAIR_MS (closed, or switched to another app), or
 *           silent for PHONE_SILENT_MS, so the laptop unpaired it
 *   M|<key> remember this laptop with this key (see remember.ts)
 * Clock check and phone heartbeat: the phone sends P|<its time> a few times after pairing and every HEARTBEAT_MS
 * after that, and the laptop answers Q|<phone time>|<laptop time>, so the phone can tell how far apart the two clocks
 * are and show the laptop's end time exactly, whatever the relay's delay, and the laptop knows the phone is there.
 */
export type LinkEvent = 'hello' | 'away' | 'back' | 'locked' | 'reset' | 'restart' | 'end' | 'unpair' | 'gone' | 'unpaired' | 'ended' | 'left'
const EVENTS: LinkEvent[] = ['hello', 'away', 'back', 'locked', 'reset', 'restart', 'end', 'unpair', 'gone', 'unpaired', 'ended', 'left']

export type LinkPhase = 'focus' | 'short' | 'long'
/** The laptop's timer. endsAt is on the laptop's clock; leftMs is the time left when the message was sent. */
export interface LinkState {
  phase: LinkPhase; running: boolean; leftMs: number; endsAt: number | null; total: number; label: string
  reset?: number | null // seconds lost, while the laptop shows a reset caused by the phone
  mode?: 'focus' | 'lecture' | 'review' | 'ivy' // the laptop's mode; Lecture and Review have no timer
  alarm?: string // the laptop's alarm ringtone, or Off, so the phone knows to vibrate with it
  guard?: boolean // the laptop's Focus guard setting; false lets the phone leave its timer during focus
}

/** The relay: this site's own when it is served from Cloudflare, otherwise the published site's. VITE_RELAY
 * points DearIvy at another relay that speaks the same protocol (an ntfy server does). */
const sameSite = typeof location !== 'undefined' && /^(dearivy\.site|([\w-]+\.)?dearivy\.pages\.dev)$/.test(location.hostname)
export const RELAY: string = import.meta.env.VITE_RELAY || `${sameSite ? location.origin : 'https://dearivy.site'}/api/relay/`

/** While paired the laptop resends its state this often; the phone unpairs after LAPTOP_SILENT_MS without a word. */
export const HEARTBEAT_MS = 20_000
export const LAPTOP_SILENT_MS = 65_000
/** The phone pings every HEARTBEAT_MS while its timer is on screen; the laptop unpairs it after PHONE_SILENT_MS
 * without a word, unless the phone said its screen was locked. */
export const PHONE_SILENT_MS = 65_000
/** A phone that leaves its timer and isn't back (or locked) within this long is unpaired on the laptop. */
export const AWAY_UNPAIR_MS = 30_000

/** A fresh channel name that nobody can guess. */
export function newChannel() {
  const bytes = crypto.getRandomValues(new Uint8Array(12))
  return 'dearivy-' + Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

function post(channel: string, body: string, leaving: boolean) {
  const url = RELAY + channel
  if (leaving && navigator.sendBeacon?.(url, body)) return
  fetch(url, { method: 'POST', body, keepalive: true }).catch(() => {})
}

/** Phone side. Uses a beacon when the page is going away, since a normal request may be cut off. */
export function sendLink(channel: string | null, event: LinkEvent, leaving = false) {
  if (channel) post(channel, event, leaving)
}

/** Laptop side: the page is going away or the code was replaced, so the phone must unpair. */
export function sendGone(channel: string) {
  post(channel, 'gone', true)
}
/** Laptop side: the student unpaired the phone here. */
export function sendUnpaired(channel: string) {
  post(channel, 'unpaired', false)
}

/** Laptop side: the student ended the session here. */
export function sendEnded(channel: string) {
  post(channel, 'ended', false)
}

/** Laptop side: the phone was away too long and is no longer paired. */
export function sendLeft(channel: string) {
  post(channel, 'left', false)
}

/** Laptop side: ask the phone to remember this laptop. */
export function sendRemember(channel: string, key: string) {
  post(channel, 'M|' + key, false)
}
/** Phone side: the key was saved. */
export function sendRemembered(channel: string, name: string) {
  post(channel, 'A|' + name.replace(/[^\w -]/g, '').slice(0, 30), false)
}

/** Laptop side. */
export function sendState(channel: string, s: LinkState) {
  post(channel, 'S|' + JSON.stringify(s), false)
}

/** Phone side: ask the laptop for its time. */
export function sendPing(channel: string) {
  post(channel, 'P|' + Date.now(), false)
}
/** Laptop side: answer a ping with the laptop's time. */
export function sendPong(channel: string, phoneTime: number) {
  post(channel, `Q|${phoneTime}|${Date.now()}`, false)
}

/** Calls the matching handler for each message on the channel until the returned function is called. */
export function listenLink(channel: string, on: {
  event?: (e: LinkEvent) => void; state?: (s: LinkState) => void
  ping?: (phoneTime: number) => void; pong?: (phoneTime: number, laptopTime: number) => void
  remember?: (key: string) => void; remembered?: (name: string) => void
}) {
  const es = new EventSource(`${RELAY}${channel}/sse`)
  es.onmessage = (m) => {
    try {
      const data = JSON.parse(m.data) as { event?: string; message?: string }
      if (data.event !== 'message' || !data.message) return
      if (data.message.startsWith('S|')) {
        const s = JSON.parse(data.message.slice(2)) as LinkState
        if (['focus', 'short', 'long'].includes(s.phase) && Number.isFinite(s.leftMs) && s.total > 0) on.state?.(s)
      } else if (data.message.startsWith('P|')) {
        const t = Number(data.message.slice(2))
        if (Number.isFinite(t)) on.ping?.(t)
      } else if (data.message.startsWith('Q|')) {
        const [, a, b] = data.message.split('|').map(Number)
        if (Number.isFinite(a) && Number.isFinite(b)) on.pong?.(a, b)
      } else if (data.message.startsWith('M|')) {
        const key = data.message.slice(2)
        if (/^[0-9a-f]{32,64}$/.test(key)) on.remember?.(key)
      } else if (data.message.startsWith('A|')) {
        on.remembered?.(data.message.slice(2) || 'Phone')
      } else if (EVENTS.includes(data.message as LinkEvent)) on.event?.(data.message as LinkEvent)
    } catch { /* not ours */ }
  }
  return () => es.close()
}
