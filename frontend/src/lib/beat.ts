/**
 * A beat clock for music the page can't hear. Spotify's audio is DRM-protected, so Pulse can't
 * measure it the way it measures DearIvy's own sounds. Instead, while a Spotify song plays, Pulse
 * swells on a clock running at that song's tempo (found by lib/tempo.ts), lined up with the
 * playback position Spotify reports. The tempo matches the song; the exact beat can drift a little.
 */

interface Source { bpm: number; positionMs: number; at: number; paused: boolean }
let source: Source | null = null

/** Set what is playing: tempo, where in the song it is, and when that position was read. */
export function setBeat(s: Source | null) { source = s }
export function beatBpm() { return source?.bpm ?? null }

// A fixed spectrum shape so the bars look like music: strong lows, a mid hump, quiet highs.
const SHAPE = Array.from({ length: 48 }, (_, i) => 0.9 * Math.exp(-i / 7) + 0.35 * Math.exp(-((i - 16) ** 2) / 60) + 0.08)

/** Levels in the same shape as the audio engine's, made from the beat clock. Null when nothing plays. */
export function beatLevels(now = performance.now()) {
  if (!source || source.paused || !source.bpm) return null
  const ms = source.positionMs + (now - source.at)
  const beatLen = 60000 / source.bpm
  const beats = ms / beatLen
  const phase = beats - Math.floor(beats)
  const downbeat = Math.floor(beats) % 4 === 0
  const kick = Math.exp(-phase * 6) * (downbeat ? 1 : 0.78) // fast attack, quick decay on every beat
  const off = Math.exp(-Math.abs(phase - 0.5) * 14) * 0.35 // a lighter hit on the off-beat
  const bass = Math.min(1, 0.18 + kick * 0.72)
  const mid = 0.2 + off * 0.5 + kick * 0.2
  const high = 0.12 + off * 0.4
  const t = now / 1000
  const bands = SHAPE.map((s, i) => {
    const wobble = 0.75 + 0.25 * Math.sin(t * (1.3 + i * 0.37) + i)
    const hit = i < 10 ? kick : i < 26 ? 0.4 * kick + off : off * 0.8
    return Math.round(Math.min(1, s * wobble * (0.35 + hit)) * 255)
  })
  return { bass, mid, high, bands }
}
