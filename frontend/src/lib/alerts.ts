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

// The alarm (one ringtone for every timer alert): it rings when a focus interval starts, when a break starts and
// when the break or the whole session ends. The tones are made on the spot, so there is no sound file to load.
export const ringtones = ['Bell', 'Chimes', 'Marimba', 'Digital', 'Harp', 'Piano', 'Music box', 'Birds', 'Gong', 'Ivy', 'Sunrise'] as const
export type Ringtone = (typeof ringtones)[number]
export type Alarm = Ringtone | 'Off'
export const alarms: readonly Alarm[] = ['Off', ...ringtones]

// One note: when it starts (s), its pitch (Hz), how long it rings (s), its wave, its loudness, any overtones as
// [pitch multiple, loudness], and a pitch it slides to.
type Note = { at: number; f: number; len: number; type: OscillatorType; vol: number; partials?: [number, number][]; to?: number }
const notes = (fs: number[], gap: number, rest: Omit<Note, 'at' | 'f'>, from = 0): Note[] => fs.map((f, i) => ({ at: from + i * gap, f, ...rest }))
const tones: Record<Ringtone, Note[]> = {
  // Three strikes of a small bell, with the bell's uneven overtones.
  Bell: [0, 0.55, 1.1].map((at) => ({ at, f: 988, len: 1.3, type: 'sine', vol: 0.3, partials: [[2.76, 0.35], [5.4, 0.15]] })),
  // Wind chimes: high, uneven, ringing on.
  Chimes: [1568, 1760, 2093, 1319, 1976, 1568, 2349].map((f, i) => ({ at: [0, 0.17, 0.3, 0.52, 0.66, 0.88, 1.05][i], f, len: 1.5, type: 'sine', vol: 0.16, partials: [[2.4, 0.2]] })),
  // A rising arpeggio, played twice.
  Marimba: [0, 0.9].flatMap((r) => notes([523, 659, 784, 1047, 784], 0.12, { len: 0.45, type: 'sine', vol: 0.32, partials: [[4, 0.25]] }, r)),
  // A clock-radio beep: four quick beeps, twice.
  Digital: [0, 0.8].flatMap((r) => notes([1046, 1046, 1046, 1046], 0.13, { len: 0.08, type: 'square', vol: 0.09 }, r)),
  // A soft upward sweep over a pentatonic scale.
  Harp: notes([523, 587, 659, 784, 880, 1047, 1175, 1319], 0.09, { len: 1.2, type: 'triangle', vol: 0.22 }),
  // A short piano phrase that lands on a chord.
  Piano: [...notes([523, 659, 784], 0.22, { len: 0.9, type: 'triangle', vol: 0.24, partials: [[2, 0.35], [3, 0.12]] }),
    ...[523, 659, 784, 1047].map((f) => ({ at: 0.72, f, len: 1.6, type: 'triangle' as const, vol: 0.14, partials: [[2, 0.3]] as [number, number][] }))],
  // A tinkling music box tune.
  'Music box': notes([1568, 1319, 1047, 1319, 1568, 2093], 0.2, { len: 0.9, type: 'sine', vol: 0.17, partials: [[3, 0.3], [5, 0.1]] }),
  // Two bursts of bird chirps.
  Birds: [0, 0.75].flatMap((r) => notes([2600, 3000, 2700, 3200], 0.1, { len: 0.07, type: 'sine', vol: 0.14, to: 3800 }, r)),
  // One deep gong, with its humming overtones.
  Gong: [{ at: 0, f: 196, len: 3, type: 'sine', vol: 0.4, partials: [[1.48, 0.5], [2.03, 0.45], [2.97, 0.25], [4.2, 0.15]] }],
  // Ivy growing: soft shoots popping up a rising scale, each note sliding up as it sprouts, with a leafy
  // rustle of tiny high taps, then opening into a warm chord.
  Ivy: [
    ...[392, 440, 523, 587, 659, 784].map((f, i) => ({ at: i * 0.13, f, len: 0.32, type: 'sine' as const, vol: 0.24, to: f * 1.5, partials: [[2, 0.2]] as [number, number][] })),
    ...[2637, 3136, 2794, 3520, 2960].map((f, i) => ({ at: 0.06 + i * 0.16, f, len: 0.05, type: 'sine' as const, vol: 0.05 })),
    ...[523, 659, 784, 1047].map((f, i) => ({ at: 0.85 + i * 0.03, f, len: 1.6, type: 'triangle' as const, vol: 0.13, partials: [[2, 0.25]] as [number, number][] })),
  ],
  // A slow rising tone that ends on a soft ping.
  Sunrise: [{ at: 0, f: 392, len: 1.2, type: 'triangle', vol: 0.16, to: 1175 }, { at: 1.1, f: 1568, len: 1.1, type: 'sine', vol: 0.2, partials: [[2.76, 0.2]] }],
}

let lastRing = 0
/** Plays the ringtone once. Calls within a few seconds of the last one are dropped, so a break ending and the
 * next focus starting straight after it ring only once. `c` is another page's own sound (the phone has its own). */
export function ring(tone: Alarm, c: AudioContext | null = audio, force = false) {
  if (tone === 'Off' || !c || c.state !== 'running' || !(tone in tones)) return
  if (!force && Date.now() - lastRing < 4000) return
  lastRing = Date.now()
  const t = c.currentTime + 0.02
  for (const n of tones[tone]) {
    for (const [mul, v] of [[1, 1] as [number, number], ...(n.partials ?? [])]) {
      const o = c.createOscillator(), g = c.createGain()
      o.type = mul === 1 ? n.type : 'sine'
      const len = mul === 1 ? n.len : n.len * 0.5
      o.frequency.setValueAtTime(n.f * mul, t + n.at)
      if (n.to) o.frequency.exponentialRampToValueAtTime(n.to * mul, t + n.at + n.len * 0.8)
      g.gain.setValueAtTime(0.0001, t + n.at)
      g.gain.exponentialRampToValueAtTime(n.vol * v, t + n.at + 0.008)
      g.gain.exponentialRampToValueAtTime(0.0001, t + n.at + len)
      o.connect(g).connect(c.destination)
      o.start(t + n.at); o.stop(t + n.at + len + 0.05)
    }
  }
}

/** Plays a ringtone straight away, from a click in Settings, so the student can hear it before choosing. */
export function previewRing(tone: Alarm) {
  unlockAudio()
  if (audio) void audio.resume().then(() => ring(tone, audio, true)).catch(() => {})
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
