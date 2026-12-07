/**
 * The live link between a paired phone and the laptop. The phone posts short messages to a private, randomly named
 * channel on ntfy.sh (a free, open publish/subscribe service that needs no account) and the laptop listens on the
 * same channel. Only these words are sent: no names, notes or timer contents.
 *   hello   the phone opened the timer
 *   away    the page was hidden or closed (the laptop waits out the grace period, since a frozen phone can't say more)
 *   back    the page came back within the grace period
 *   reset   the phone reset the interval because the student left
 *   restart the student restarted the interval on the phone
 *   end     the student ended the session on the phone
 */
export type LinkEvent = 'hello' | 'away' | 'back' | 'reset' | 'restart' | 'end'
const EVENTS: LinkEvent[] = ['hello', 'away', 'back', 'reset', 'restart', 'end']

const RELAY = 'https://ntfy.sh/'

/** A fresh channel name that nobody can guess. */
export function newChannel() {
  const bytes = crypto.getRandomValues(new Uint8Array(12))
  return 'dearivy-' + Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

/** Phone side. Uses a beacon when the page is going away, since a normal request may be cut off. */
export function sendLink(channel: string | null, event: LinkEvent, leaving = false) {
  if (!channel) return
  const url = RELAY + channel
  if (leaving && navigator.sendBeacon?.(url, event)) return
  fetch(url, { method: 'POST', body: event, keepalive: true }).catch(() => {})
}

/** Laptop side: calls onEvent for each message from the phone until the returned function is called. */
export function listenLink(channel: string, onEvent: (e: LinkEvent) => void) {
  const es = new EventSource(`${RELAY}${channel}/sse`)
  es.onmessage = (m) => {
    try {
      const data = JSON.parse(m.data) as { event?: string; message?: string }
      const e = data.message as LinkEvent
      if (data.event === 'message' && EVENTS.includes(e)) onEvent(e)
    } catch { /* not ours */ }
  }
  return () => es.close()
}
