import { useEffect, useRef, useState } from 'react'
import { audioRunning, playFile, playSound, setVolume as engineVolume, stopSound, unlockAudio, type SoundId } from '../audio/engine'
import { focusSounds } from '../data/sample'
import { spotifyEmbed } from '../lib/spotify'
import { spotifyUri } from '../lib/spotifyAuth'
import type { SpotifyFull } from '../lib/spotifyPlayer'
import { Note, Pause, Play, Plus, Skip, Volume } from './Icons'

interface Track { id: string; name: string; kind: string; tint: readonly string[]; url?: string }

interface Props {
  onBreak: boolean
  musicInBreaks: boolean
  spotifyUrl?: string | null
  full?: SpotifyFull // full-length playback for a linked Premium account
}

/**
 * Zone 4: focus sounds (Section 4.2.5). Off by default; the art opens the sound list.
 * Built-in sounds are generated live (audio/engine.ts). Students can add their own files,
 * which stay on their device as blob URLs for this visit.
 */
export function MusicPlayer({ onBreak, musicInBreaks, spotifyUrl = null, full }: Props) {
  const embed = spotifyEmbed(spotifyUrl)
  const [hideSpotify, setHideSpotify] = useState(false)
  const [own, setOwn] = useState<Track[]>([])
  const [trackId, setTrackId] = useState<string | null>(null)
  const [playing, setPlaying] = useState(false)
  const [open, setOpen] = useState(false)
  const [volume, setVolume] = useState(60)
  const ref = useRef<HTMLDivElement>(null)
  const file = useRef<HTMLInputElement>(null)

  const fullReady = full?.status === 'ready'
  const uri = spotifyUrl ? spotifyUri(spotifyUrl) : null
  const spotifyTrack: Track[] = embed ? [{ id: 'spotify', name: 'Spotify', kind: fullReady ? 'Your playlist · full songs' : 'Your link · plays in Spotify’s player', tint: ['#1ed760', '#0f3d22'] }] : []
  const list: Track[] = [...spotifyTrack, ...focusSounds, ...own]
  const current = list.find((t) => t.id === trackId) ?? null
  const held = onBreak && !musicInBreaks
  const isSpotify = current?.id === 'spotify'
  const sounding = playing && !held && current !== null && !isSpotify
  const inApp = isSpotify && fullReady && !!uri // Spotify plays in DearIvy itself, controlled from this bar
  const now = inApp ? full!.now : null
  const active = sounding || (inApp && playing && !held && !!now && !now.paused)
  const showPause = inApp ? playing && !now?.paused : playing

  // Start the playlist on DearIvy's own Spotify device when it's chosen or changed.
  const started = useRef<string | null>(null)
  useEffect(() => {
    if (!inApp || !playing || started.current === uri) return
    started.current = uri
    void full!.play(uri!)
  }, [inApp, playing, uri]) // eslint-disable-line react-hooks/exhaustive-deps
  // Breaks pause Spotify too unless music is allowed in breaks; leaving Spotify for another sound pauses it.
  useEffect(() => {
    if (!fullReady || started.current === null) return
    if (!inApp || held || !playing) full!.pause()
    else full!.resume()
  }, [inApp, held, playing, fullReady]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!inApp) started.current = null }, [inApp])

  // A playlist picked in Account or pasted in Settings starts in the player straight away.
  const lastUrl = useRef(spotifyUrl)
  useEffect(() => {
    if (spotifyUrl === lastUrl.current) return
    lastUrl.current = spotifyUrl
    if (embed) { setTrackId('spotify'); setHideSpotify(false); setPlaying(true) }
    else if (trackId === 'spotify') { setTrackId(null); setPlaying(false) }
  }, [spotifyUrl]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])

  // The engine follows what should be heard: the chosen track, playing, and not held for a break.
  useEffect(() => {
    if (!sounding || !current) { stopSound(); return }
    if (current.url) playFile(current.url)
    else playSound(current.id as SoundId)
  }, [sounding, current?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => stopSound(), [])
  useEffect(() => { engineVolume(volume / 100); full?.setVolume(volume / 100) }, [volume, fullReady]) // eslint-disable-line react-hooks/exhaustive-deps

  // If the browser still holds sound back a moment after Play, say so instead of looking broken.
  const [blocked, setBlocked] = useState(false)
  useEffect(() => {
    if (!sounding) { setBlocked(false); return }
    const id = window.setTimeout(() => setBlocked(!audioRunning()), 900)
    return () => window.clearTimeout(id)
  }, [sounding, current?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  // Safari only lets sound out when it starts inside the tap itself, so built-in sounds start here
  // straight away; the effect above then finds them already playing.
  const startNow = (t: Track | undefined) => {
    if (!t || t.id === 'spotify' || held) return
    if (t.url) playFile(t.url)
    else playSound(t.id as SoundId)
  }
  const pick = (id: string) => { unlockAudio(); startNow(list.find((t) => t.id === id)); if (id === 'spotify') full?.activate(); setTrackId(id); setPlaying(true); setOpen(false); setHideSpotify(false) }
  const toggle = () => {
    unlockAudio()
    if (inApp) {
      full!.activate()
      if (playing && !now?.paused) return setPlaying(false)
      setPlaying(true); full!.resume(); return
    }
    if (isSpotify) return setHideSpotify(!hideSpotify)
    if (!current) return pick(list.find((t) => t.id !== 'spotify')!.id)
    if (blocked) return setBlocked(false) // the tap itself (unlockAudio above) lets the sound out
    if (!playing) startNow(current)
    setPlaying(!playing)
  }
  const skip = () => {
    unlockAudio()
    if (inApp) return full!.next()
    const next = list[(list.findIndex((t) => t.id === trackId) + 1) % list.length]
    if (playing) startNow(next)
    setTrackId(next.id)
  }
  const addFiles = (files: FileList) => {
    const added = [...files].filter((f) => f.type.startsWith('audio/')).slice(0, 10).map((f, i) => ({
      id: `own-${Date.now()}-${i}`, name: f.name.replace(/\.[^.]+$/, ''), kind: 'Your music', tint: ['#a99ad6', '#2f2a44'] as const, url: URL.createObjectURL(f),
    }))
    if (!added.length) return
    setOwn((o) => [...o, ...added])
    pick(added[0].id)
  }

  return (
    <div className="zone z-bl" ref={ref}>
      {isSpotify && embed && !inApp && (
        <div className={`glass spotify-card ${hideSpotify || open ? 'tucked' : ''}`}>
          <iframe title="Spotify player" src={embed} width="100%" height="152" loading="lazy"
            allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" />
        </div>
      )}
      {open && (
        <div className="glass music-list" role="menu" aria-label="Study music">
          <p className="list-label">Study music · all instrumental</p>
          <div className="music-scroll">
            {list.map((s) => (
              <button key={s.id} role="menuitemradio" aria-checked={trackId === s.id} className={`music-item ${trackId === s.id ? 'on' : ''}`} onClick={() => pick(s.id)}>
                <span className="art sm" style={{ background: `linear-gradient(135deg, ${s.tint[0]}, ${s.tint[1]})` }}>
                  {trackId === s.id && active && <span className="eq sm" aria-hidden="true"><i /><i /><i /></span>}
                </span>
                <span className="mi-text"><span>{s.name}</span><small>{s.kind}</small></span>
              </button>
            ))}
          </div>
          <input ref={file} type="file" accept="audio/*" multiple hidden onChange={(e) => { if (e.target.files) addFiles(e.target.files); e.target.value = '' }} />
          <button className="music-item add" onClick={() => file.current?.click()}><span className="art sm"><Plus size={14} /></span> Add your own music…</button>
          {!embed && <p className="list-hint">Spotify: connect your account under Account, or paste a playlist link in Settings. Free accounts work.</p>}
          {trackId !== null && (
            <button className="music-item muted" onClick={() => { setTrackId(null); setPlaying(false); setOpen(false) }}>Turn sounds off</button>
          )}
          <label className="volume">
            <Volume size={16} />
            <input type="range" min={0} max={100} value={volume} onChange={(e) => setVolume(+e.target.value)} aria-label="Volume" />
          </label>
        </div>
      )}
      <div className={`glass music ${active ? 'is-playing' : ''}`}>
        <button className={`art ${active ? 'playing' : ''}`} aria-label="Choose a focus sound" aria-expanded={open} onClick={() => setOpen(!open)}
          style={{ background: now?.image ? `center / cover url("${now.image}")` : current ? `linear-gradient(135deg, ${current.tint[0]}, ${current.tint[1]})` : undefined }}>
          {active ? <span className="eq" aria-hidden="true"><i /><i /><i /></span> : <Note size={18} />}
        </button>
        <div className="music-text">
          <strong>{inApp ? now?.name ?? 'Spotify' : current ? current.name : 'Study music'}</strong>
          <small>{inApp ? (playing && held ? 'Paused for your break' : now ? (now.bpm ? `${now.artists} · ${Math.round(now.bpm)} bpm` : now.artists) : full!.message ?? 'Starting on Spotify…') : isSpotify ? (hideSpotify ? 'Still playing · tap to show' : 'Use the player above') : blocked ? 'Sound is blocked · tap play again' : current ? (playing && held ? 'Paused for your break' : current.kind) : 'Off · tap to choose'}</small>
        </div>
        {isSpotify && !inApp
          ? <button className="round-btn spotify-toggle" aria-label={hideSpotify ? 'Show Spotify player' : 'Hide Spotify player'} onClick={toggle}>{hideSpotify ? '▴' : '▾'}</button>
          : <button className="round-btn" aria-label={showPause ? 'Pause' : 'Play'} onClick={toggle}>{showPause ? <Pause size={16} /> : <Play size={16} />}</button>}
        <button className="round-btn plain" aria-label="Next sound" disabled={current === null} onClick={skip}><Skip size={16} /></button>
      </div>
    </div>
  )
}
