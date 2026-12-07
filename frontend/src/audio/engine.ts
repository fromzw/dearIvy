// Study music, generated live with the Web Audio API: the app ships no audio files and keeps
// working offline. Every track is an original instrumental, built from a small drum kit and a
// few synth voices on a 16-step sequencer. Students can also add their own files, which play
// from a local blob URL and never leave the device.

export type SoundId = 'lofi' | 'rnb' | 'boombap' | 'office' | 'trap' | 'jazzhop' | 'piano' | 'deep'
  | 'neosoul' | 'synthwave' | 'bossa' | 'citypop' | 'guitar' | 'gfunk' | 'strings' | 'chillwave'

let ctx: AudioContext | null = null
let currentKey: string | null = null // what is playing now, so a repeat start from the same tap is ignored
const AC: typeof AudioContext = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
let master: GainNode
let glue: DynamicsCompressorNode
let reverb: ConvolverNode
let stopCurrent: (() => void) | null = null
let volume = 0.6
let analyser: AnalyserNode | null = null
let bins: Uint8Array<ArrayBuffer> | null = null

function ac() {
  if (!ctx) {
    ctx = new AC()
    // Safari can suspend or "interrupt" the context (another app takes the speakers, the Mac sleeps).
    // Any later tap or key press brings it back while music should be playing.
    const wake = () => { if (ctx && ctx.state !== 'running' && stopCurrent) void ctx.resume().catch(() => {}) }
    document.addEventListener('pointerdown', wake, true)
    document.addEventListener('keydown', wake, true)
    master = ctx.createGain()
    master.gain.value = volume
    glue = ctx.createDynamicsCompressor()
    glue.threshold.value = -14; glue.knee.value = 10; glue.ratio.value = 4; glue.attack.value = 0.004; glue.release.value = 0.2
    glue.connect(master).connect(ctx.destination)
    analyser = ctx.createAnalyser(); analyser.fftSize = 256; analyser.smoothingTimeConstant = 0.82
    glue.connect(analyser)
    bins = new Uint8Array(analyser.frequencyBinCount)
    reverb = ctx.createConvolver()
    reverb.buffer = impulse(ctx, 2.6, 2.8)
    const wet = ctx.createGain()
    wet.gain.value = 0.28
    reverb.connect(wet).connect(glue)
  }
  if (ctx.state !== 'running') void ctx.resume().catch(() => {})
  return ctx
}

/**
 * Call from inside a tap or click. Safari only lets sound start inside the gesture itself, and on an
 * iPhone Web Audio follows the silent switch unless the page asks for playback audio.
 */
export function unlockAudio() {
  try { (navigator as Navigator & { audioSession?: { type: string } }).audioSession!.type = 'playback' } catch { /* not supported */ }
  const c = ac()
  const b = c.createBuffer(1, 1, c.sampleRate)
  const src = c.createBufferSource(); src.buffer = b; src.connect(c.destination); src.start()
}

/** How loud the music is right now, 0 to 1, in three bands: for visuals that move with it. */
export function levels() {
  if (!analyser || !bins || !stopCurrent || ctx?.state !== 'running') return null
  analyser.getByteFrequencyData(bins)
  const avg = (a: number, b: number) => { let s = 0; for (let i = a; i < b; i++) s += bins![i]; return s / (b - a) / 255 }
  return { bass: avg(1, 6), mid: avg(6, 30), high: avg(30, 90), bands: Array.from(bins.slice(1, 49)) }
}

/** Whether the browser is actually letting sound out (false while it waits for a tap). */
export function audioRunning() { return ctx?.state === 'running' }

function impulse(c: AudioContext, seconds: number, decay: number) {
  const len = c.sampleRate * seconds
  const b = c.createBuffer(2, len, c.sampleRate)
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch)
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay)
  }
  return b
}

let noiseBuf: AudioBuffer | null = null
function noise(c: AudioContext) {
  if (noiseBuf) return noiseBuf
  const len = c.sampleRate * 2
  noiseBuf = c.createBuffer(1, len, c.sampleRate)
  const d = noiseBuf.getChannelData(0)
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1
  return noiseBuf
}

const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12)
const pick = <T,>(a: readonly T[]) => a[Math.floor(Math.random() * a.length)]

function filt(c: AudioContext, type: BiquadFilterType, freq: number, q = 0.7) {
  const f = c.createBiquadFilter()
  f.type = type; f.frequency.value = freq; f.Q.value = q
  return f
}

function env(g: GainNode, t: number, peak: number, attack: number, dur: number) {
  g.gain.setValueAtTime(0.0001, t)
  g.gain.linearRampToValueAtTime(peak, t + attack)
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
}

let satCurve: Float32Array<ArrayBuffer> | null = null
function saturator(c: AudioContext, drive = 2.2) {
  if (!satCurve) {
    satCurve = new Float32Array(1024)
    for (let i = 0; i < 1024; i++) { const x = (i / 1023) * 2 - 1; satCurve[i] = Math.tanh(x * drive) / Math.tanh(drive) }
  }
  const w = c.createWaveShaper(); w.curve = satCurve; w.oversample = '2x'
  return w
}

/* ---------------- drum kit ---------------- */


function kit(c: AudioContext, out: AudioNode) {
  const hit = (t: number, dur: number, peak: number, f: BiquadFilterNode, offset = Math.random()) => {
    const s = c.createBufferSource(); s.buffer = noise(c)
    const g = c.createGain(); env(g, t, peak, 0.002, dur)
    s.connect(f).connect(g).connect(out); s.start(t, offset); s.stop(t + dur + 0.05)
  }
  const kick = (t: number, gain = 1, punch = 1) => {
    const o = c.createOscillator(); const g = c.createGain()
    o.frequency.setValueAtTime(150 * punch, t); o.frequency.exponentialRampToValueAtTime(46, t + 0.12)
    env(g, t, 0.9 * gain, 0.003, 0.42)
    o.connect(g).connect(out); o.start(t); o.stop(t + 0.45)
    hit(t, 0.006, 0.1 * gain, filt(c, 'highpass', 3000)) // beater click
  }
  const snare = (t: number, gain = 1) => {
    const o = c.createOscillator(); const g = c.createGain(); o.type = 'triangle'
    o.frequency.setValueAtTime(220, t); o.frequency.exponentialRampToValueAtTime(160, t + 0.08)
    env(g, t, 0.35 * gain, 0.002, 0.12); o.connect(g).connect(out); o.start(t); o.stop(t + 0.15)
    hit(t, 0.09, 0.16 * gain, filt(c, 'bandpass', 1800, 1.2))
  }
  const clap = (t: number, gain = 1) => {
    for (let i = 0; i < 3; i++) hit(t + i * 0.011, 0.015, 0.22 * gain, filt(c, 'bandpass', 1300, 1.6))
    hit(t + 0.033, 0.08, 0.14 * gain, filt(c, 'bandpass', 1200, 1.4))
  }
  const snap = (t: number, gain = 1) => {
    hit(t, 0.03, 0.22 * gain, filt(c, 'bandpass', 2600, 3))
    const o = c.createOscillator(); const g = c.createGain(); o.frequency.value = 1900
    env(g, t, 0.08 * gain, 0.001, 0.03); o.connect(g).connect(out); o.start(t); o.stop(t + 0.04)
  }
  // Hats, shakers and brushes are tonal (a soft metallic tick), not noise, so nothing hisses.
  const tick = (t: number, dur: number, peak: number, freq: number) => {
    const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = freq
    const m = c.createOscillator(); m.frequency.value = freq * 1.47
    const mi = c.createGain(); mi.gain.value = freq * 0.6
    const g = c.createGain(); env(g, t, peak, 0.001, dur)
    m.connect(mi).connect(o.frequency); o.connect(g).connect(out)
    o.start(t); m.start(t); o.stop(t + dur + 0.02); m.stop(t + dur + 0.02)
  }
  const hat = (t: number, gain = 1, open = false) => tick(t, open ? 0.16 : 0.035, (open ? 0.03 : 0.035) * gain, open ? 5200 : 6400)
  const shaker = (t: number, gain = 1) => tick(t, 0.03, 0.02 * gain, 5600)
  const rim = (t: number, gain = 1) => {
    const o = c.createOscillator(); const g = c.createGain(); o.type = 'square'; o.frequency.value = 820
    env(g, t, 0.07 * gain, 0.001, 0.04); o.connect(filt(c, 'bandpass', 1700, 3)).connect(g).connect(out); o.start(t); o.stop(t + 0.06)
  }
  const brush = (t: number, gain = 1) => tick(t, 0.05, 0.018 * gain, 4300)
  const crackle = (_t: number) => { /* removed: no vinyl hiss */ }
  return { kick, snare, clap, snap, hat, shaker, rim, brush, crackle }
}

/* ---------------- instruments ---------------- */

function instruments(c: AudioContext, dry: AudioNode, wet: AudioNode) {
  const both = (g: AudioNode, send = 0.5) => { g.connect(dry); const s = c.createGain(); s.gain.value = send; g.connect(s).connect(wet) }

  /** Electric piano: two-operator FM with a bell that fades into a warm sine, plus slow tremolo. */
  const epiano = (n: number, t: number, dur: number, peak = 0.08) => {
    const f = midi(n)
    const car = c.createOscillator(); car.frequency.value = f
    const mod = c.createOscillator(); mod.frequency.value = f
    const mi = c.createGain(); mi.gain.setValueAtTime(f * 1.6, t); mi.gain.exponentialRampToValueAtTime(f * 0.08, t + 0.6)
    const bell = c.createOscillator(); bell.frequency.value = f * 4.01
    const bg = c.createGain(); env(bg, t, peak * 0.15, 0.002, 0.35)
    const g = c.createGain(); env(g, t, peak, 0.006, dur)
    const trem = c.createOscillator(); trem.frequency.value = 4.6
    const td = c.createGain(); td.gain.value = peak * 0.12
    mod.connect(mi).connect(car.frequency); trem.connect(td).connect(g.gain)
    car.connect(g); bell.connect(bg).connect(g)
    both(g, 0.45)
    for (const o of [car, mod, bell, trem]) { o.start(t); o.stop(t + dur + 0.1) }
  }
  /** Acoustic-ish piano: triangle with a quick bright partial. */
  const piano = (n: number, t: number, dur: number, peak = 0.07) => {
    const f = midi(n)
    const o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = f
    const o2 = c.createOscillator(); o2.frequency.value = f * 2.002
    const o3 = c.createOscillator(); o3.frequency.value = f * 3.003
    const g = c.createGain(); env(g, t, peak, 0.004, dur)
    const g2 = c.createGain(); env(g2, t, peak * 0.3, 0.002, dur * 0.4)
    const g3 = c.createGain(); env(g3, t, peak * 0.1, 0.002, 0.25)
    const lp = filt(c, 'lowpass', Math.min(9000, f * 9))
    o.connect(g); o2.connect(g2).connect(g); o3.connect(g3).connect(g); g.connect(lp)
    both(lp, 0.55)
    for (const x of [o, o2, o3]) { x.start(t); x.stop(t + dur + 0.1) }
  }
  /** 808-style sub: sine with gentle drive and an optional glide to the next note. */
  const sub = (n: number, t: number, dur: number, peak = 0.32, glideTo?: number) => {
    const o = c.createOscillator(); o.frequency.setValueAtTime(midi(n), t)
    if (glideTo !== undefined) o.frequency.exponentialRampToValueAtTime(midi(glideTo), t + Math.min(0.18, dur * 0.5))
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + 0.008)
    g.gain.setValueAtTime(peak, t + dur * 0.6); g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    const sat = saturator(c, 1.8)
    o.connect(sat).connect(g).connect(dry)
    o.start(t); o.stop(t + dur + 0.05)
  }
  /** Round finger bass for boom-bap and jazz. */
  const bass = (n: number, t: number, dur: number, peak = 0.3) => {
    const o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = midi(n)
    const o2 = c.createOscillator(); o2.frequency.value = midi(n)
    const lp = filt(c, 'lowpass', 700, 1)
    lp.frequency.setValueAtTime(1400, t); lp.frequency.exponentialRampToValueAtTime(420, t + 0.15)
    const g = c.createGain(); env(g, t, peak, 0.006, dur)
    o.connect(lp); o2.connect(lp); lp.connect(g).connect(dry)
    o.start(t); o2.start(t); o.stop(t + dur + 0.05); o2.stop(t + dur + 0.05)
  }
  /** Plucked string: sawtooth through a closing filter. Bright enough to read as a guitar riff. */
  const pluck = (n: number, t: number, dur: number, peak = 0.09, bright = 3200) => {
    const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = midi(n)
    const o2 = c.createOscillator(); o2.type = 'square'; o2.frequency.value = midi(n) * 1.003
    const lp = filt(c, 'lowpass', bright, 4)
    lp.frequency.setValueAtTime(bright, t); lp.frequency.exponentialRampToValueAtTime(380, t + dur * 0.8)
    const g = c.createGain(); env(g, t, peak, 0.003, dur)
    const g2 = c.createGain(); g2.gain.value = 0.35
    o.connect(lp); o2.connect(g2).connect(lp); lp.connect(saturator(c, 2.6)).connect(g)
    both(g, 0.3)
    o.start(t); o2.start(t); o.stop(t + dur + 0.05); o2.stop(t + dur + 0.05)
  }
  /** Bell / vibraphone: sine with an inharmonic partial and a soft tremolo. */
  const bell = (n: number, t: number, dur: number, peak = 0.06, ratio = 3.5) => {
    const f = midi(n)
    const o = c.createOscillator(); o.frequency.value = f
    const m = c.createOscillator(); m.frequency.value = f * ratio
    const mi = c.createGain(); mi.gain.setValueAtTime(f * 1.2, t); mi.gain.exponentialRampToValueAtTime(1, t + dur)
    const g = c.createGain(); env(g, t, peak, 0.003, dur)
    m.connect(mi).connect(o.frequency); o.connect(g)
    both(g, 0.7)
    o.start(t); m.start(t); o.stop(t + dur + 0.05); m.stop(t + dur + 0.05)
  }
  /** Warm pad: three detuned saws under a low filter, slow in and out. */
  const pad = (notes: number[], t: number, dur: number, peak = 0.025, cutoff = 1200) => {
    const lp = filt(c, 'lowpass', cutoff, 0.5)
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t)
    g.gain.linearRampToValueAtTime(peak, t + Math.min(1.5, dur * 0.35)); g.gain.setValueAtTime(peak, t + dur * 0.7)
    g.gain.linearRampToValueAtTime(0.0001, t + dur)
    lp.connect(g); both(g, 0.8)
    for (const n of notes) for (const d of [-7, 0, 7]) {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = midi(n); o.detune.value = d
      o.connect(lp); o.start(t); o.stop(t + dur + 0.05)
    }
  }
  return { epiano, piano, sub, bass, pluck, bell, pad }
}

/* ---------------- tracks ---------------- */

type Kit = ReturnType<typeof kit>
type Inst = ReturnType<typeof instruments>
interface Track {
  bpm: number
  swing: number // 0 to 0.5 of a 16th, applied to off-beat 16ths
  bars: number
  lpf?: number // tone of the whole track, for dusty or warm mixes
  gain?: number // evens out loudness between tracks
  step: (s: number, bar: number, t: number, d: number, k: Kit, i: Inst) => void // d is one 16th in seconds
}

const chord = (root: number, shape: readonly number[]) => shape.map((x) => root + x)
const MAJ9 = [0, 4, 7, 11, 14], MIN9 = [0, 3, 7, 10, 14], MIN7 = [0, 3, 7, 10], DOM9 = [0, 4, 7, 10, 14], MAJ7 = [0, 4, 7, 11], MIN11 = [0, 3, 7, 10, 17]

const tracks: Record<SoundId, Track> = {
  // Warm seventh chords, soft kick and snare, lazy hats and vinyl crackle.
  lofi: {
    bpm: 76, swing: 0.22, bars: 4, lpf: 3200,
    step(s, bar, t, d, k, i) {
      const prog = [[53, MAJ9], [52, MIN7], [50, MIN9], [48, MAJ7]] as const
      const [root, shape] = prog[bar]
      if (s === 0) chord(root, shape).forEach((n, j) => i.epiano(n, t + j * 0.018, d * 15, 0.05))
      if (s === 10 && Math.random() < 0.5) chord(root, shape).slice(1).forEach((n) => i.epiano(n + 12, t, d * 5, 0.025))
      if (s === 0) i.bass(root - 24, t, d * 6, 0.26)
      if (s === 10) i.bass(root - 24 + 7, t, d * 4, 0.2)
      if (s === 0 || s === 7 || (s === 10 && bar % 2)) k.kick(t, 0.8)
      if (s === 4 || s === 12) k.snare(t, 0.55)
      if (s % 2 === 0) k.hat(t, s % 4 ? 0.5 : 0.8)
      if (Math.random() < 0.5) k.crackle(t + Math.random() * d)
    },
  },
  // Late-night R&B: lush ninth chords on electric piano, an 808 that slides, finger snaps, rolling hats.
  rnb: {
    bpm: 68, swing: 0.12, bars: 4, gain: 0.65,
    step(s, bar, t, d, k, i) {
      const prog = [[56, MAJ9], [55, MIN7], [53, MIN9], [58, DOM9]] as const
      const [root, shape] = prog[bar]
      if (s === 0) chord(root, shape).forEach((n, j) => i.epiano(n, t + j * 0.025, d * 14, 0.055))
      if (s === 11) chord(root, shape).slice(2).forEach((n) => i.epiano(n, t, d * 4, 0.035))
      if (s === 0) i.pad(chord(root, [0, 7, 16]), t, d * 16, 0.012, 900)
      const next = prog[(bar + 1) % 4][0]
      if (s === 0) i.sub(root - 24, t, d * 6, 0.26)
      if (s === 7) i.sub(root - 24, t, d * 3, 0.22)
      if (s === 13) i.sub(root - 24 + 12, t, d * 3, 0.24, next - 24)
      if (s === 0 || s === 7 || s === 9) k.kick(t, 0.85)
      if (s === 4 || s === 12) { k.snap(t, 0.9); k.clap(t, 0.35) }
      if (s % 2 === 0) k.hat(t, 0.55)
      if ((s === 14 || s === 6) && Math.random() < 0.5) for (let r = 0; r < 3; r++) k.hat(t + (r * d * 2) / 3, 0.35 + r * 0.1) // triplet roll
      if (s === 15 && bar === 3) k.hat(t, 0.5, true)
    },
  },
  // Head-nod boom-bap: chopped minor piano, hard kick and snare, swung hats, round bass.
  boombap: {
    bpm: 88, swing: 0.3, bars: 4, gain: 0.85, lpf: 5200,
    step(s, bar, t, d, k, i) {
      const prog = [[57, MIN9], [50, MIN9], [53, MAJ7], [52, DOM9]] as const
      const [root, shape] = prog[bar]
      const notes = chord(root, shape)
      if (s === 0) notes.forEach((n) => i.piano(n, t, d * 5, 0.06))
      if (s === 3 || s === 6) notes.slice(1, 4).forEach((n) => i.piano(n, t, d * 2.5, 0.05))
      if (s === 10 && bar % 2) i.piano(notes[4] + 12, t, d * 4, 0.05)
      if (s === 0) i.bass(root - 24, t, d * 3, 0.32)
      if (s === 7) i.bass(root - 24, t, d * 2, 0.26)
      if (s === 10) i.bass(root - 24 + 7, t, d * 3, 0.28)
      if (s === 0 || s === 7 || s === 10) k.kick(t, 1, 1.1)
      if (s === 4 || s === 12) k.snare(t, 0.95)
      if (s % 2 === 0) k.hat(t, s % 4 ? 0.55 : 0.85)
      if (s === 14 && bar === 3) k.hat(t, 0.6, true)
      if (Math.random() < 0.25) k.crackle(t)
    },
  },
  // A confident, bluesy stomp for getting work done: driving riff, claps on the backbeat, shaker.
  office: {
    bpm: 104, swing: 0.06, bars: 4, gain: 0.85,
    step(s, bar, t, d, k, i) {
      // E minor pentatonic riff over two bars, answered by a turnaround.
      const riffA = [40, -1, 43, -1, 45, -1, 46, 47, -1, -1, 50, -1, 47, -1, 45, 43]
      const riffB = [40, -1, 43, -1, 45, -1, 47, -1, 50, -1, 52, 50, 47, -1, 45, -1]
      const riff = bar % 2 ? riffB : riffA
      const n = riff[s]
      if (n > 0) i.pluck(n + 12, t, d * 1.8, 0.075, 2800)
      if (n > 0 && s % 4 === 0) i.bass(n - 12, t, d * 2, 0.26)
      if (s === 0 && bar === 3) chord(52, [0, 7, 10, 15]).forEach((x) => i.epiano(x, t, d * 8, 0.04))
      if (s % 4 === 0) k.kick(t, 0.95, 1.15)
      if (s === 4 || s === 12) { k.clap(t, 1); k.snare(t, 0.35) }
      if (s % 2 === 1) k.shaker(t, 1)
      else k.shaker(t, 0.6)
      if (s === 14) k.hat(t, 0.45, true)
    },
  },
  // Chill trap: half-time drums, gliding 808, bell melody, hat rolls.
  trap: {
    bpm: 140, swing: 0, bars: 4, gain: 0.55,
    step(s, bar, t, d, k, i) {
      const prog = [[49, MIN9], [45, MAJ9], [52, MAJ7], [47, MIN7]] as const
      const [root, shape] = prog[bar]
      if (s === 0) i.pad(chord(root, shape).slice(0, 4), t, d * 16, 0.014, 1400)
      const scale = [0, 3, 5, 7, 10, 12, 15]
      if ((s === 0 || s === 3 || s === 6 || s === 10 || s === 12) && Math.random() < 0.75) i.bell(root + 12 + pick(scale), t, d * 4, 0.045)
      const prev = prog[(bar + 3) % 4][0]
      if (s === 0) i.sub(root - 24, t, d * 7, 0.36)
      if (s === 10) i.sub(prev - 24, t, d * 5, 0.3, root - 24)
      if (s === 0 || s === 10 || (s === 3 && bar % 2)) k.kick(t, 0.9)
      if (s === 8) { k.clap(t, 0.9); k.snare(t, 0.4) }
      if (s % 2 === 0) k.hat(t, 0.5)
      if ((s === 6 || s === 14) && Math.random() < 0.6) for (let r = 0; r < 4; r++) k.hat(t + (r * d) / 2, 0.3 + r * 0.08)
      if (s === 15 && bar === 3) k.hat(t, 0.5, true)
    },
  },
  // Jazz-hop: walking bass, vibraphone, brushes and rim clicks.
  jazzhop: {
    bpm: 84, swing: 0.33, bars: 4, lpf: 6000,
    step(s, bar, t, d, k, i) {
      const prog = [[50, MIN11], [55, DOM9], [48, MAJ9], [57, DOM9]] as const
      const [root, shape] = prog[bar]
      if (s === 0 || s === 9) chord(root, shape).slice(1).forEach((n, j) => i.epiano(n, t + j * 0.02, d * (s ? 6 : 9), 0.04))
      if (s % 4 === 0) { const walk = [0, 3, 5, 7]; i.bass(root - 24 + walk[s / 4], t, d * 3.6, 0.28) }
      if ((s === 2 || s === 6 || s === 11 || s === 14) && Math.random() < 0.6) i.bell(root + 12 + pick([0, 2, 3, 7, 10, 14]), t, d * 6, 0.04, 4)
      if (s === 0 || s === 10) k.kick(t, 0.7)
      if (s === 4 || s === 12) k.rim(t, 1.2)
      if (s % 2 === 0) k.brush(t, s % 4 ? 0.7 : 1)
      if (s % 4 === 2) k.hat(t, 0.35)
    },
  },
  // Soft generative piano: pentatonic, slow, never quite repeats.
  piano: {
    bpm: 66, swing: 0, bars: 4, gain: 4.5,
    step(s, bar, t, d, _k, i) {
      const roots = [57, 53, 60, 55]
      const root = roots[bar]
      if (s === 0) [0, 7, 16].forEach((iv) => i.piano(root - 12 + iv, t, d * 16, 0.04))
      if (s % 2 === 0 && Math.random() < 0.45) i.piano(root + pick([0, 2, 4, 7, 9]) + (Math.random() < 0.35 ? 12 : 0), t, d * 10, 0.05 + Math.random() * 0.02)
    },
  },
  // Deep focus: slow pads and a soft pulse, nothing that pulls attention.
  deep: {
    bpm: 60, swing: 0, bars: 4, gain: 1.3, lpf: 4000,
    step(s, bar, t, d, k, i) {
      const prog = [[48, MAJ9], [45, MIN9], [41, MAJ9], [43, DOM9]] as const
      const [root, shape] = prog[bar]
      if (s === 0) i.pad(chord(root, shape), t, d * 17, 0.02, 1000)
      if (s === 0) i.sub(root - 12, t, d * 14, 0.14)
      if (s % 4 === 0 && Math.random() < 0.6) i.bell(root + 24 + pick([0, 4, 7, 11, 14]), t, d * 10, 0.025, 2)
      if (s === 0 || s === 8) k.kick(t, 0.35)
    },
  },
  // Neo-soul: lazy ninth chords that lean behind the beat, round bass, rim and soft hats.
  neosoul: {
    bpm: 82, swing: 0.28, bars: 4, gain: 1.05,
    step(s, bar, t, d, k, i) {
      const prog = [[51, MAJ9], [53, MIN9], [55, MIN7], [50, DOM9]] as const
      const [root, shape] = prog[bar]
      if (s === 0 || s === 7) chord(root, shape).forEach((n, j) => i.epiano(n, t + 0.03 + j * 0.03, d * (s ? 8 : 7), s ? 0.04 : 0.05))
      if (s === 0) i.bass(root - 24, t, d * 3, 0.28)
      if (s === 3) i.bass(root - 24 + 10, t, d * 2, 0.2)
      if (s === 8) i.bass(root - 24 + 7, t, d * 4, 0.24)
      if (s === 14) i.bass(root - 24 + 5, t, d * 2, 0.18)
      if (s === 0 || s === 10) k.kick(t, 0.8)
      if (s === 4 || s === 12) k.snare(t, 0.45)
      if (s === 4 || s === 12) k.rim(t, 0.6)
      if (s % 2 === 0) k.hat(t, s % 4 ? 0.45 : 0.7)
    },
  },
  // Synthwave: driving eighth-note bass, an arpeggio and a wide pad, four-on-the-floor kick.
  synthwave: {
    bpm: 96, swing: 0, bars: 4, gain: 0.85,
    step(s, bar, t, d, k, i) {
      const prog = [[57, [0, 3, 7]], [53, [0, 4, 7]], [48, [0, 4, 7]], [55, [0, 4, 7]]] as const
      const [root, shape] = prog[bar]
      if (s === 0) i.pad(chord(root, [...shape, 12]), t, d * 16, 0.02, 1600)
      if (s % 2 === 0) i.bass(root - 24 + (s % 4 === 2 ? 12 : 0), t, d * 1.6, 0.22)
      const arp = [0, 1, 2, 3, 2, 1, 0, 2]
      if (s % 2 === 0) i.pluck(root + 12 + [...shape, 12][arp[(s / 2) % 8]], t, d * 1.8, 0.035, 2600)
      if (s % 4 === 0) k.kick(t, 0.75)
      if (s === 4 || s === 12) { k.snare(t, 0.5); k.clap(t, 0.25) }
      if (s % 2 === 1) k.hat(t, 0.35)
    },
  },
  // Bossa nova: nylon-like plucked chords in the classic syncopation, walking bass on the root and fifth.
  bossa: {
    bpm: 120, swing: 0.05, bars: 4, gain: 1.15, lpf: 6000,
    step(s, bar, t, d, k, i) {
      const prog = [[55, MAJ7], [57, MIN7], [50, DOM9], [55, MAJ9]] as const
      const [root, shape] = prog[bar]
      if ([0, 3, 6, 10, 13].includes(s)) chord(root, shape).slice(1).forEach((n, j) => i.pluck(n, t + j * 0.012, d * 2.2, 0.026, 1800))
      if (s === 0) i.bass(root - 24, t, d * 5, 0.26)
      if (s === 6) i.bass(root - 24 + 7, t, d * 2, 0.22)
      if (s === 8) i.bass(root - 24 + 7, t, d * 5, 0.24)
      if (s === 14) i.bass(root - 24, t, d * 2, 0.2)
      if ([0, 3, 6, 10, 12].includes(s)) k.rim(t, 0.7)
      if (s % 2 === 0) k.shaker(t, s % 4 ? 0.7 : 1)
      if (s === 0 || s === 8) k.kick(t, 0.4)
    },
  },
  // City pop: bright major-seventh keys, a funky bass line and crisp drums.
  citypop: {
    bpm: 104, swing: 0.08, bars: 4, gain: 0.75,
    step(s, bar, t, d, k, i) {
      const prog = [[53, MAJ9], [52, MIN7], [50, MIN9], [55, DOM9]] as const
      const [root, shape] = prog[bar]
      if (s === 0 || s === 6 || s === 10) chord(root, shape).forEach((n, j) => i.epiano(n, t + j * 0.012, d * (s ? 3 : 6), 0.04))
      const line = [0, null, 12, null, 0, 7, null, 10, 0, null, 12, 7, null, 5, 3, null]
      const n = line[s]; if (n !== null) i.bass(root - 24 + n, t, d * 1.5, 0.24)
      if (s === 2 || s === 9) i.bell(root + 24 + pick([0, 4, 7, 11]), t, d * 4, 0.025, 4)
      if (s === 0 || s === 8 || s === 11) k.kick(t, 0.8)
      if (s === 4 || s === 12) k.snare(t, 0.55)
      if (s % 2 === 0) k.hat(t, 0.55); else if (s === 15) k.hat(t, 0.6, true)
    },
  },
  // Acoustic guitar: gentle fingerpicked patterns over open chords, no drums.
  guitar: {
    bpm: 72, swing: 0.06, bars: 4, gain: 1.7, lpf: 4200,
    step(s, bar, t, d, _k, i) {
      const prog = [[52, [0, 7, 12, 15, 19]], [48, [0, 7, 12, 16, 19]], [55, [0, 7, 12, 16, 19]], [50, [0, 7, 12, 17, 21]]] as const
      const [root, shape] = prog[bar]
      const pattern = [0, 2, 1, 3, 4, 3, 1, 2]
      if (s % 2 === 0) i.pluck(root - 12 + shape[pattern[(s / 2) % 8]], t, d * 6, s === 0 ? 0.045 : 0.03, 1500)
      if (s === 0 || s === 8) i.bass(root - 24, t, d * 7, 0.18)
    },
  },
  // West-coast funk beat: smooth whiny lead, deep sub, hand claps. Laid back, no vocals.
  gfunk: {
    bpm: 92, swing: 0.16, bars: 4, gain: 0.6,
    step(s, bar, t, d, k, i) {
      const prog = [[57, MIN9], [57, MIN9], [55, DOM9], [53, MAJ9]] as const
      const [root, shape] = prog[bar]
      if (s === 0) i.pad(chord(root, shape).slice(0, 4), t, d * 16, 0.016, 1400)
      if (s === 0) i.sub(root - 24, t, d * 3, 0.26)
      if (s === 6) i.sub(root - 24 + 7, t, d * 2, 0.2)
      if (s === 10) i.sub(root - 24 + 12, t, d * 4, 0.22, root - 24 + 10)
      const lead = [12, null, null, 15, null, 12, null, 10, null, null, 7, null, 10, null, null, null]
      const n = lead[s]; if (n !== null && bar % 2 === 1) i.bell(root + 12 + n, t, d * 3, 0.03, 1.01)
      if (s === 0 || s === 3 || s === 10) k.kick(t, 0.85)
      if (s === 4 || s === 12) k.clap(t, 0.6)
      if (s % 2 === 0) k.hat(t, s % 4 ? 0.5 : 0.75)
      if (s === 14) k.hat(t, 0.5, true)
    },
  },
  // Soft strings: slow, swelling chords and a high bell melody that comes and goes. Good for reading.
  strings: {
    bpm: 60, swing: 0, bars: 4, gain: 2.0, lpf: 5000,
    step(s, bar, t, d, _k, i) {
      const prog = [[50, [0, 7, 15, 19]], [46, [0, 7, 16, 19]], [53, [0, 7, 16, 19]], [48, [0, 7, 16, 21]]] as const
      const [root, shape] = prog[bar]
      if (s === 0) i.pad(chord(root, shape), t, d * 16.5, 0.022, 1800)
      if (s === 0) i.bass(root - 12, t, d * 15, 0.12)
      if (s % 4 === 0 && Math.random() < 0.5) i.piano(root + 24 + pick([0, 2, 3, 7]), t, d * 8, 0.03)
    },
  },
  // Chillwave: hazy chords through a low filter, side-chained feel, slow kick and soft clap.
  chillwave: {
    bpm: 84, swing: 0.1, bars: 4, gain: 0.85, lpf: 3800,
    step(s, bar, t, d, k, i) {
      const prog = [[52, MAJ9], [57, MIN9], [55, MAJ7], [50, MIN11]] as const
      const [root, shape] = prog[bar]
      if (s % 4 === 1) i.pad(chord(root, shape).slice(0, 4), t, d * 3, 0.018, 1300)
      if (s === 0) i.sub(root - 24, t, d * 8, 0.18)
      if (s === 8) i.sub(root - 24 + 7, t, d * 6, 0.15)
      if ((s === 2 || s === 10) && Math.random() < 0.7) i.bell(root + 12 + pick([0, 4, 7, 11, 14]), t, d * 6, 0.03, 2)
      if (s === 0 || s === 8) k.kick(t, 0.7)
      if (s === 4 || s === 12) k.clap(t, 0.35)
      if (s % 2 === 0) k.shaker(t, 0.6)
    },
  },
}

function runTrack(c: AudioContext, out: GainNode, tr: Track) {
  const level = c.createGain(); level.gain.value = tr.gain ?? 1; level.connect(out)
  const tone = filt(c, 'lowpass', tr.lpf ?? 16000, 0.5)
  tone.connect(level)
  const send = c.createGain(); send.gain.value = tr.gain ?? 1; send.connect(reverb)
  const drums = c.createGain(); drums.gain.value = 0.9; drums.connect(tone)
  const k = kit(c, drums)
  const i = instruments(c, tone, send)
  const d = 60 / tr.bpm / 4
  let next = c.currentTime + 0.12, step = 0
  const id = window.setInterval(() => {
    while (next < c.currentTime + 0.25) {
      const s = step % 16
      const bar = Math.floor(step / 16) % tr.bars
      const swing = s % 2 ? tr.swing * d : 0
      tr.step(s, bar, next + swing, d, k, i)
      next += d
      step++
    }
  }, 50)
  return () => window.clearInterval(id)
}

function fadeIn() {
  const c = ac()
  const out = c.createGain()
  out.gain.setValueAtTime(0, c.currentTime)
  out.gain.linearRampToValueAtTime(1, c.currentTime + 1.2)
  out.connect(glue)
  return out
}

function fadeOutAndStop() {
  currentKey = null
  if (!stopCurrent) return
  const s = stopCurrent
  stopCurrent = null
  s()
}

export function playSound(id: SoundId) {
  if (currentKey === id && stopCurrent) return
  fadeOutAndStop()
  currentKey = id
  const c = ac()
  const out = fadeIn()
  const stop = runTrack(c, out, tracks[id])
  stopCurrent = () => {
    const t = c.currentTime
    stop()
    out.gain.cancelScheduledValues(t); out.gain.setValueAtTime(out.gain.value, t); out.gain.linearRampToValueAtTime(0, t + 0.6)
    window.setTimeout(() => out.disconnect(), 3000)
  }
}

export function playFile(url: string) {
  if (currentKey === url && stopCurrent) return
  fadeOutAndStop()
  currentKey = url
  const c = ac()
  const out = fadeIn()
  const el = new Audio(url)
  el.loop = true
  const src = c.createMediaElementSource(el)
  src.connect(out)
  void el.play().catch(() => {})
  stopCurrent = () => { el.pause(); src.disconnect(); out.disconnect() }
}

export function stopSound() { fadeOutAndStop() }

export function setVolume(v: number) {
  volume = v
  if (ctx) master.gain.setTargetAtTime(v, ctx.currentTime, 0.1)
}

/** Renders a few seconds of a track offline, for tests and previews. */
export async function renderPreview(id: SoundId, seconds = 8, sampleRate = 22050) {
  const off = new OfflineAudioContext(2, sampleRate * seconds, sampleRate)
  const out = off.createGain(); out.connect(off.destination)
  const rv = off.createConvolver(); rv.buffer = impulse(off as unknown as AudioContext, 2.6, 2.8)
  const wet = off.createGain(); wet.gain.value = 0.28; rv.connect(wet).connect(off.destination)
  const prevRv = reverb; reverb = rv
  const prevNoise = noiseBuf; noiseBuf = null
  const c = off as unknown as AudioContext
  const tr = tracks[id]
  const level = c.createGain(); level.gain.value = tr.gain ?? 1; level.connect(out)
  const tone = filt(c, 'lowpass', tr.lpf ?? 16000, 0.5); tone.connect(level)
  const send = c.createGain(); send.gain.value = tr.gain ?? 1; send.connect(rv)
  const k = kit(c, tone); const i = instruments(c, tone, send)
  const d = 60 / tr.bpm / 4
  for (let step = 0, t = 0.05; t < seconds; step++, t += d) {
    const s = step % 16
    tr.step(s, Math.floor(step / 16) % tr.bars, t + (s % 2 ? tr.swing * d : 0), d, k, i)
  }
  reverb = prevRv; noiseBuf = prevNoise
  return off.startRendering()
}
