import { useCallback, useEffect, useRef, useState } from 'react'
import type { SpotifyLink } from '../data/authApi'
import { setBeat } from './beat'
import { canStream, freshLink, spotifyAvailability } from './spotifyAuth'
import { findTempo, type Tempo } from './tempo'

/**
 * Full-length Spotify playback inside DearIvy with the Web Playback SDK. The browser tab becomes a
 * Spotify Connect device called "DearIvy", and the music bar controls it. Spotify only allows this
 * for Premium accounts; free accounts get `account_error`, and DearIvy falls back to the embed player.
 */

interface SdkTrack { name: string; uri: string; artists: { name: string; uri?: string }[]; album: { images: { url: string; width?: number }[] } }
interface SdkState { paused: boolean; position: number; duration: number; track_window: { current_track: SdkTrack | null } }
interface SdkPlayer {
  connect(): Promise<boolean>
  disconnect(): void
  addListener(ev: string, cb: (arg: never) => void): void
  togglePlay(): Promise<void>
  pause(): Promise<void>
  resume(): Promise<void>
  nextTrack(): Promise<void>
  previousTrack(): Promise<void>
  setVolume(v: number): Promise<void>
  activateElement(): Promise<void>
}
declare global {
  interface Window {
    onSpotifyWebPlaybackSDKReady?: () => void
    Spotify?: { Player: new (o: { name: string; getOAuthToken: (cb: (t: string) => void) => void; volume?: number }) => SdkPlayer }
  }
}

let sdkLoading: Promise<void> | null = null
function loadSdk(): Promise<void> {
  if (window.Spotify) return Promise.resolve()
  sdkLoading ??= new Promise<void>((resolve, reject) => {
    window.onSpotifyWebPlaybackSDKReady = () => resolve()
    const s = document.createElement('script')
    s.src = 'https://sdk.scdn.co/spotify-player.js'
    s.async = true
    s.onerror = () => { sdkLoading = null; reject(new Error('Spotify’s player could not be loaded.')) }
    document.head.appendChild(s)
  })
  return sdkLoading
}

export type FullStatus = 'off' | 'connecting' | 'ready' | 'premium-needed' | 'reconnect' | 'error'

export interface NowPlaying { uri: string; name: string; artists: string; image: string | null; paused: boolean; bpm: number | null }

export interface SpotifyFull {
  status: FullStatus
  message: string | null
  now: NowPlaying | null
  /** Call inside the tap that starts music (Safari and phones only allow sound from a gesture). */
  activate: () => void
  play: (uri: string) => Promise<boolean>
  toggle: () => void
  pause: () => void
  resume: () => void
  next: () => void
  previous: () => void
  setVolume: (v: number) => void
}

export function useSpotifyFull(link: SpotifyLink | null, onLink: (l: SpotifyLink) => void): SpotifyFull {
  const [status, setStatus] = useState<FullStatus>('off')
  const [message, setMessage] = useState<string | null>(null)
  const [now, setNow] = useState<NowPlaying | null>(null)
  // Pulse follows the song: its tempo (looked up once per song) and the position Spotify reports.
  const tempo = useRef<{ uri: string; t: Tempo | null }>({ uri: '', t: null })
  const lastState = useRef<{ uri: string; position: number; at: number; paused: boolean } | null>(null)
  const syncBeat = () => {
    const st = lastState.current, t = tempo.current
    setBeat(st && t.uri === st.uri && t.t ? { bpm: t.t.bpm, positionMs: st.position, at: st.at, paused: st.paused } : null)
  }
  const player = useRef<SdkPlayer | null>(null)
  const device = useRef<string | null>(null)
  const linkRef = useRef(link)
  linkRef.current = link
  const onLinkRef = useRef(onLink)
  onLinkRef.current = onLink

  const token = useCallback(async () => {
    const l = linkRef.current
    if (!l) throw new Error('Spotify isn’t connected.')
    const f = await freshLink(l)
    if (f !== l) onLinkRef.current(f)
    return f.accessToken
  }, [])

  const id = link?.id
  const streams = canStream(link)
  useEffect(() => {
    if (!id || spotifyAvailability() === 'desktop') { setStatus('off'); return }
    if (!streams) { setStatus('reconnect'); setMessage('Reconnect Spotify once to play full songs in DearIvy.'); return }
    let live = true
    setStatus('connecting'); setMessage(null)
    loadSdk().then(() => {
      if (!live || !window.Spotify) return
      const p = new window.Spotify.Player({ name: 'DearIvy', volume: 0.6, getOAuthToken: (cb) => { token().then(cb, () => {}) } })
      player.current = p
      const fail = (st: FullStatus, msg: string) => () => { if (live) { setStatus(st); setMessage(msg) } }
      p.addListener('ready', (({ device_id }: { device_id: string }) => { device.current = device_id; if (live) { setStatus('ready'); setMessage(null) } }) as (a: never) => void)
      p.addListener('not_ready', (() => { device.current = null; if (live) setStatus('connecting') }) as (a: never) => void)
      p.addListener('account_error', fail('premium-needed', 'Full songs in DearIvy need Spotify Premium. Your playlists still play in Spotify’s player.') as (a: never) => void)
      p.addListener('authentication_error', fail('reconnect', 'Spotify asked to sign in again. Please reconnect Spotify.') as (a: never) => void)
      p.addListener('initialization_error', fail('error', 'This browser can’t play Spotify inside DearIvy, so Spotify’s player is used instead.') as (a: never) => void)
      p.addListener('playback_error', (({ message: m }: { message: string }) => { if (live) setMessage(m || 'Spotify couldn’t play that.') }) as (a: never) => void)
      p.addListener('player_state_changed', ((st: SdkState | null) => {
        if (!live) return
        const t = st?.track_window.current_track
        if (!st || !t) { setNow(null); lastState.current = null; syncBeat(); return }
        const imgs = [...t.album.images].sort((a, b) => (a.width ?? 300) - (b.width ?? 300))
        lastState.current = { uri: t.uri, position: st.position, at: performance.now(), paused: st.paused }
        if (tempo.current.uri !== t.uri) {
          tempo.current = { uri: t.uri, t: null }
          const uri = t.uri
          void token().catch(() => undefined).then((tok) => findTempo(uri, t.name, t.artists[0]?.name ?? '', t.artists[0]?.uri, tok)).then((found) => {
            if (!live || tempo.current.uri !== uri) return
            tempo.current = { uri, t: found }
            syncBeat()
            setNow((n) => (n && n.uri === uri ? { ...n, bpm: found.bpm } : n))
          })
        }
        syncBeat()
        const bpm = tempo.current.uri === t.uri ? tempo.current.t?.bpm ?? null : null
        setNow({ uri: t.uri, name: t.name, artists: t.artists.map((a) => a.name).join(', '), image: (imgs.find((i) => (i.width ?? 300) >= 64) ?? imgs[0])?.url ?? null, paused: st.paused, bpm })
      }) as (a: never) => void)
      void p.connect()
    }).catch((e: Error) => { if (live) { setStatus('error'); setMessage(e.message) } })
    return () => { live = false; player.current?.disconnect(); player.current = null; device.current = null; setNow(null); lastState.current = null; setBeat(null) }
  }, [id, streams, token])

  const play = useCallback(async (uri: string) => {
    if (!device.current) return false
    try {
      const body = uri.includes(':track:') ? { uris: [uri] } : { context_uri: uri }
      const r = await fetch(`https://api.spotify.com/v1/me/player/play?device_id=${device.current}`, {
        method: 'PUT', headers: { Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      })
      if (r.status === 403) { setStatus('premium-needed'); setMessage('Full songs in DearIvy need Spotify Premium. Your playlists still play in Spotify’s player.'); return false }
      if (!r.ok && r.status !== 202) { setMessage('Spotify couldn’t start that playlist. Please try again.'); return false }
      setMessage(null)
      return true
    } catch { setMessage('Spotify couldn’t be reached.'); return false }
  }, [token])

  const call = (f: (p: SdkPlayer) => Promise<void>) => () => { if (player.current) void f(player.current).catch(() => {}) }
  return {
    status, message, now, play,
    activate: () => { void player.current?.activateElement().catch(() => {}) },
    toggle: call((p) => p.togglePlay()),
    pause: call((p) => p.pause()),
    resume: call((p) => p.resume()),
    next: call((p) => p.nextTrack()),
    previous: call((p) => p.previousTrack()),
    setVolume: (v: number) => { void player.current?.setVolume(v).catch(() => {}) },
  }
}
