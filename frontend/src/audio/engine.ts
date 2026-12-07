// Focus sounds, generated live with the Web Audio API so the app ships no audio files
// and keeps working offline. Everything is instrumental or ambient (Section 4.2.5).
// Students can also add their own tracks; those play from a local blob URL and never leave the device.

export type SoundId = 'lofi' | 'piano' | 'rain' | 'waves' | 'fire' | 'cafe' | 'brown' | 'white'

let ctx: AudioContext | null = null
let master: GainNode
let reverb: ConvolverNode
let stopCurrent: (() => void) | null = null
let volume = 0.6

function ac() {
  if (!ctx) {
    ctx = new AudioContext()
    master = ctx.createGain()
    master.gain.value = volume
    master.connect(ctx.destination)
    reverb = ctx.createConvolver()
    reverb.buffer = impulse(ctx, 3.2, 2.4)
    const wet = ctx.createGain()
    wet.gain.value = 0.35
    reverb.connect(wet).connect(master)
  }
  if (ctx.state === 'suspended') void ctx.resume()
  return ctx
}

function impulse(c: AudioContext, seconds: number, decay: number) {
  const len = c.sampleRate * seconds
  const b = c.createBuffer(2, len, c.sampleRate)
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch)
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay)
  }
  return b
}

const noiseCache = new Map<string, AudioBuffer>()
function noise(c: AudioContext, color: 'white' | 'pink' | 'brown') {
  const hit = noiseCache.get(color)
  if (hit) return hit
  const len = c.sampleRate * 4
  const b = c.createBuffer(2, len, c.sampleRate)
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch)
    let last = 0, b0 = 0, b1 = 0, b2 = 0
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1
      if (color === 'white') d[i] = w * 0.5
      else if (color === 'brown') { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.2 }
      else { b0 = 0.997 * b0 + w * 0.029; b1 = 0.985 * b1 + w * 0.032; b2 = 0.95 * b2 + w * 0.048; d[i] = (b0 + b1 + b2 + w * 0.02) * 0.9 }
    }
  }
  noiseCache.set(color, b)
  return b
}

function loop(c: AudioContext, color: 'white' | 'pink' | 'brown', out: AudioNode, gain: number) {
  const src = c.createBufferSource()
  src.buffer = noise(c, color)
  src.loop = true
  src.loopStart = Math.random()
  const g = c.createGain()
  g.gain.value = gain
  src.connect(g).connect(out)
  src.start()
  return { src, g }
}

function filter(c: AudioContext, type: BiquadFilterType, freq: number, q = 0.7) {
  const f = c.createBiquadFilter()
  f.type = type; f.frequency.value = freq; f.Q.value = q
  return f
}

/** A soft tone with a quick attack and long decay: the base of the piano and keys. */
function tone(c: AudioContext, out: AudioNode, freq: number, t: number, dur: number, peak: number, wave: OscillatorType = 'triangle') {
  const o = c.createOscillator(); o.type = wave; o.frequency.value = freq
  const o2 = c.createOscillator(); o2.type = 'sine'; o2.frequency.value = freq * 2.001
  const g = c.createGain(); const g2 = c.createGain(); g2.gain.value = 0.18
  g.gain.setValueAtTime(0, t)
  g.gain.linearRampToValueAtTime(peak, t + 0.012)
  g.gain.exponentialRampToValueAtTime(0.0008, t + dur)
  o.connect(g); o2.connect(g2).connect(g); g.connect(out)
  o.start(t); o2.start(t); o.stop(t + dur + 0.05); o2.stop(t + dur + 0.05)
}

function burst(c: AudioContext, out: AudioNode, t: number, dur: number, peak: number, f: BiquadFilterNode) {
  const s = c.createBufferSource(); s.buffer = noise(c, 'white')
  const g = c.createGain()
  g.gain.setValueAtTime(peak, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur)
  s.connect(f).connect(g).connect(out)
  s.start(t, Math.random() * 3); s.stop(t + dur + 0.02)
}

const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12)

/** Runs fn every tick with a little lookahead, so scheduled notes stay in time. */
function scheduler(fn: (now: number) => void, everyMs = 60) {
  const id = window.setInterval(() => fn(ctx!.currentTime), everyMs)
  return () => window.clearInterval(id)
}

const builders: Record<SoundId, (c: AudioContext, out: GainNode) => () => void> = {
  white: (c, out) => { const lp = filter(c, 'lowpass', 7000); lp.connect(out); const n = loop(c, 'white', lp, 0.22); return () => n.src.stop() },
  brown: (c, out) => { const n = loop(c, 'brown', out, 0.55); return () => n.src.stop() },
  rain: (c, out) => {
    const hp = filter(c, 'highpass', 400); const lp = filter(c, 'lowpass', 6500); hp.connect(lp).connect(out)
    const a = loop(c, 'pink', hp, 0.5); const b = loop(c, 'brown', out, 0.25)
    let next = c.currentTime
    const stop = scheduler((now) => {
      while (next < now + 0.2) { // individual drops on a window or leaf
        burst(c, out, next, 0.03 + Math.random() * 0.04, 0.05 + Math.random() * 0.08, filter(c, 'bandpass', 2500 + Math.random() * 4000, 4))
        next += 0.02 + Math.random() * 0.09
      }
    })
    return () => { stop(); a.src.stop(); b.src.stop() }
  },
  waves: (c, out) => {
    const lp = filter(c, 'lowpass', 900); const g = c.createGain(); g.gain.value = 0.2; lp.connect(g).connect(out)
    const n = loop(c, 'pink', lp, 1)
    const lfo = c.createOscillator(); lfo.frequency.value = 1 / 9
    const depth = c.createGain(); depth.gain.value = 0.18; lfo.connect(depth).connect(g.gain)
    const lfo2 = c.createOscillator(); lfo2.frequency.value = 1 / 9
    const fd = c.createGain(); fd.gain.value = 600; lfo2.connect(fd).connect(lp.frequency)
    lfo.start(); lfo2.start()
    return () => { n.src.stop(); lfo.stop(); lfo2.stop() }
  },
  fire: (c, out) => {
    const lp = filter(c, 'lowpass', 500); lp.connect(out)
    const n = loop(c, 'brown', lp, 0.9)
    let next = c.currentTime
    const stop = scheduler((now) => {
      while (next < now + 0.2) {
        const big = Math.random() < 0.12
        burst(c, out, next, big ? 0.06 : 0.015, big ? 0.35 : 0.08 + Math.random() * 0.1, filter(c, 'highpass', 1500 + Math.random() * 2500))
        next += Math.random() * (Math.random() < 0.7 ? 0.08 : 0.5)
      }
    })
    return () => { stop(); n.src.stop() }
  },
  cafe: (c, out) => {
    const bp = filter(c, 'bandpass', 700, 0.6); const g = c.createGain(); g.gain.value = 0.9; bp.connect(g).connect(out)
    const n = loop(c, 'pink', bp, 1)
    const lfo = c.createOscillator(); lfo.frequency.value = 0.23
    const d = c.createGain(); d.gain.value = 0.25; lfo.connect(d).connect(g.gain); lfo.start()
    let next = c.currentTime + 1
    const stop = scheduler((now) => {
      while (next < now + 0.3) { // a cup or spoon somewhere in the room
        const f = 2200 + Math.random() * 1800
        tone(c, reverb, f, next, 0.5, 0.025, 'sine'); tone(c, out, f * 1.5, next, 0.25, 0.012, 'sine')
        next += 2 + Math.random() * 6
      }
    })
    return () => { stop(); n.src.stop(); lfo.stop() }
  },
  piano: (c, out) => {
    // A slow, generative piece on a pentatonic scale: never repeats, never surprises.
    const bus = c.createGain(); bus.gain.value = 0.9; bus.connect(out); bus.connect(reverb)
    const scale = [0, 2, 4, 7, 9]
    const roots = [57, 53, 60, 55]
    let next = c.currentTime + 0.1, step = 0
    const stop = scheduler((now) => {
      while (next < now + 0.3) {
        const root = roots[Math.floor(step / 8) % roots.length]
        if (step % 8 === 0) [0, 7, 16].forEach((iv) => tone(c, bus, midi(root - 12 + iv), next, 5, 0.05))
        if (Math.random() < 0.75) {
          const n = root + scale[Math.floor(Math.random() * scale.length)] + (Math.random() < 0.4 ? 12 : 0)
          tone(c, bus, midi(n), next, 3.5, 0.07 + Math.random() * 0.03)
        }
        next += [0.6, 0.9, 1.2][Math.floor(Math.random() * 3)]
        step++
      }
    })
    return () => stop()
  },
  lofi: (c, out) => {
    // 72 bpm: warm seventh chords, a soft kick and snare, hats and a little vinyl crackle.
    const warm = filter(c, 'lowpass', 2400); warm.connect(out)
    const keys = c.createGain(); keys.gain.value = 0.8; keys.connect(warm); keys.connect(reverb)
    const chords = [[53, 57, 60, 64], [52, 55, 59, 62], [50, 53, 57, 60], [48, 52, 55, 59]]
    const beat = 60 / 72 / 2
    let next = c.currentTime + 0.1, step = 0
    const stop = scheduler((now) => {
      while (next < now + 0.3) {
        const bar = Math.floor(step / 8) % chords.length
        const s = step % 8
        if (s === 0) chords[bar].forEach((n, i) => tone(c, keys, midi(n), next + i * 0.015, beat * 7, 0.045, 'triangle'))
        if (s === 0) tone(c, warm, midi(chords[bar][0] - 24), next, beat * 4, 0.12, 'sine')
        if (s === 0 || s === 5) { // kick
          const o = c.createOscillator(); const g = c.createGain()
          o.frequency.setValueAtTime(110, next); o.frequency.exponentialRampToValueAtTime(42, next + 0.18)
          g.gain.setValueAtTime(0.5, next); g.gain.exponentialRampToValueAtTime(0.001, next + 0.3)
          o.connect(g).connect(warm); o.start(next); o.stop(next + 0.32)
        }
        if (s === 2 || s === 6) burst(c, warm, next + 0.02, 0.16, 0.22, filter(c, 'bandpass', 1800, 0.8)) // snare
        burst(c, out, next + (s % 2 ? beat * 0.12 : 0), 0.04, s % 2 ? 0.025 : 0.04, filter(c, 'highpass', 7000)) // hat, lightly swung
        if (Math.random() < 0.35) burst(c, out, next + Math.random() * beat, 0.006, 0.05, filter(c, 'highpass', 2500)) // crackle
        next += beat
        step++
      }
    })
    return () => stop()
  },
}

function fadeIn() {
  const c = ac()
  const out = c.createGain()
  out.gain.setValueAtTime(0, c.currentTime)
  out.gain.linearRampToValueAtTime(1, c.currentTime + 1.2)
  out.connect(master)
  return out
}

function fadeOutAndStop() {
  if (!stopCurrent) return
  const s = stopCurrent
  stopCurrent = null
  s()
}

export function playSound(id: SoundId) {
  fadeOutAndStop()
  const c = ac()
  const out = fadeIn()
  const stop = builders[id](c, out)
  stopCurrent = () => {
    const t = c.currentTime
    out.gain.cancelScheduledValues(t); out.gain.setValueAtTime(out.gain.value, t); out.gain.linearRampToValueAtTime(0, t + 0.6)
    window.setTimeout(() => { stop(); out.disconnect() }, 700)
  }
}

export function playFile(url: string) {
  fadeOutAndStop()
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
