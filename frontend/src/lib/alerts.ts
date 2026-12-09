// Sounds and system notifications for reminders: breaks and their end (C6), and reviews that are due (E3).
// A notification shows only where the browser or app allows it and the student said yes.

let audio: AudioContext | null = null

/** Browsers only let a page play sound after a click, so the first click of a session wakes the sound up. */
export function unlockAudio() {
  try {
    audio ??= new AudioContext()
    void audio.resume()
  } catch { /* no Web Audio */ }
}

/** A soft two-note bell: rising when focus starts again, falling when a break starts. */
export function chime(kind: 'break' | 'focus' | 'soon' = 'break') {
  if (!audio || audio.state !== 'running') return
  const t = audio.currentTime
  const notes = kind === 'break' ? [880, 660] : kind === 'focus' ? [660, 880] : [660, 880, 660, 880]
  for (const [i, f] of notes.entries()) {
    const o = audio.createOscillator(), g = audio.createGain()
    o.type = 'sine'; o.frequency.value = f
    g.gain.setValueAtTime(0.0001, t + i * 0.28)
    g.gain.exponentialRampToValueAtTime(0.25, t + i * 0.28 + 0.02)
    g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.28 + 0.7)
    o.connect(g).connect(audio.destination)
    o.start(t + i * 0.28); o.stop(t + i * 0.28 + 0.75)
  }
}

export const canNotify = () => typeof Notification !== 'undefined'
export const notifyAllowed = () => canNotify() && Notification.permission === 'granted'

/** Asks once for permission to show notifications. Call it from a click. */
export async function askToNotify(): Promise<boolean> {
  if (!canNotify()) return false
  if (Notification.permission === 'default') { try { await Notification.requestPermission() } catch { /* refused */ } }
  return Notification.permission === 'granted'
}

/** A system notification. `tag` replaces an older one of the same kind; `open` is where clicking it goes. */
export function notify(text: string, tag: string, open?: string) {
  if (!notifyAllowed()) return
  const opts = { body: text, icon: 'icon-192.png', tag, renotify: true, data: { open } } as NotificationOptions
  const plain = () => {
    try {
      const n = new Notification('DearIvy', opts)
      n.onclick = () => { window.focus(); if (open) location.href = open; n.close() }
    } catch { /* not allowed here */ }
  }
  if (!navigator.serviceWorker) return plain()
  navigator.serviceWorker.getRegistration().then((r) => { if (r) return r.showNotification('DearIvy', opts); plain() }).catch(plain)
}
