/**
 * The live link between a paired phone and the laptop. Both sides post short messages to a private, randomly named
 * channel on ntfy.sh (a free, open publish/subscribe service that needs no account) and listen on the same channel.
 * No names or notes are sent: only the timer's state and these words.
 *
 * Phone to laptop:
 *   hello   the phone opened the timer (the laptop answers with its state)
 *   away    the page was hidden or closed (the laptop waits out the grace period, since a frozen phone can't say more)
 *   back    the page came back within the grace period
 *   reset   the phone reset the interval because the student left
 *   restart the student restarted the interval on the phone
 *   end     the student ended the session on the phone
 *   unpair  the phone left to pair again
 * Laptop to phone: S|{timer state}, whenever the timer starts, pauses, resets or changes phase.
 */
export type LinkEvent = 'hello' | 'away' | 'back' | 'reset' | 'restart' | 'end' | 'unpair'
const EVENTS: LinkEvent[] = ['hello', 'away', 'back', 'reset', 'restart', 'end', 'unpair']

export type LinkPhase = 'focus' | 'short' | 'long'
/** The laptop's timer. leftMs is the time left when the message was sent, so the two clocks need not agree. */
export interface LinkState { phase: LinkPhase; running: boolean; leftMs: number; total: number; label: string }

const RELAY = 'https://ntfy.sh/'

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

/** Laptop side. */
export function sendState(channel: string, s: LinkState) {
  post(channel, 'S|' + JSON.stringify(s), false)
}

/** Calls onEvent or onState for each message on the channel until the returned function is called. */
export function listenLink(channel: string, on: { event?: (e: LinkEvent) => void; state?: (s: LinkState) => void }) {
  const es = new EventSource(`${RELAY}${channel}/sse`)
  es.onmessage = (m) => {
    try {
      const data = JSON.parse(m.data) as { event?: string; message?: string }
      if (data.event !== 'message' || !data.message) return
      if (data.message.startsWith('S|')) {
        const s = JSON.parse(data.message.slice(2)) as LinkState
        if (['focus', 'short', 'long'].includes(s.phase) && Number.isFinite(s.leftMs) && s.total > 0) on.state?.(s)
      } else if (EVENTS.includes(data.message as LinkEvent)) on.event?.(data.message as LinkEvent)
    } catch { /* not ours */ }
  }
  return () => es.close()
}
