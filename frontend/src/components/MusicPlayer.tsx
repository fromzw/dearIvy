import { useEffect, useRef, useState } from 'react'
import { focusSounds } from '../data/sample'
import { Note, Pause, Play, Skip, Volume } from './Icons'

const spotifyTracks = [
  { name: 'Weightless', by: 'Instrumental Study' },
  { name: 'Clair de Lune', by: 'Instrumental Study' },
  { name: 'Rain on Glass', by: 'Instrumental Study' },
]

interface Props {
  spotify: boolean
  onBreak: boolean
  musicInBreaks: boolean
}

/**
 * Zone 4: focus sounds (Section 4.2.5). Off by default; the art opens the sound list.
 * Playback is simulated until the royalty-free loops and the Spotify Web Playback SDK are wired in.
 */
export function MusicPlayer({ spotify, onBreak, musicInBreaks }: Props) {
  const [track, setTrack] = useState<number | null>(null)
  const [playing, setPlaying] = useState(false)
  const [open, setOpen] = useState(false)
  const [volume, setVolume] = useState(60)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])

  const list = spotify ? spotifyTracks.map((t, i) => ({ id: String(i), name: t.name, tint: ['#5c9b73', '#1f3a2a'] as readonly string[] })) : focusSounds
  const current = track === null ? null : list[track % list.length]
  const paused = onBreak && !musicInBreaks
  const sounding = playing && !paused && current !== null

  const play = () => {
    if (track === null) setTrack(0)
    setPlaying(!playing)
  }

  return (
    <div className="zone z-bl" ref={ref}>
      {open && (
        <div className="glass music-list" role="menu" aria-label="Focus sounds">
          <p className="list-label">{spotify ? 'Spotify · Instrumental Study' : 'Focus sounds · instrumental only'}</p>
          {list.map((s, i) => (
            <button key={s.id} role="menuitemradio" aria-checked={track === i} className={`music-item ${track === i ? 'on' : ''}`}
              onClick={() => { setTrack(i); setPlaying(true); setOpen(false) }}>
              <span className="art sm" style={{ background: `linear-gradient(135deg, ${s.tint[0]}, ${s.tint[1]})` }} />
              {s.name}
            </button>
          ))}
          {track !== null && (
            <button className="music-item muted" onClick={() => { setTrack(null); setPlaying(false); setOpen(false) }}>Turn sounds off</button>
          )}
          <label className="volume">
            <Volume size={16} />
            <input type="range" min={0} max={100} value={volume} onChange={(e) => setVolume(+e.target.value)} aria-label="Volume" />
          </label>
        </div>
      )}
      <div className="glass music">
        <button className={`art ${sounding ? 'playing' : ''}`} aria-label="Choose a focus sound" aria-expanded={open} onClick={() => setOpen(!open)}
          style={{ background: current ? `linear-gradient(135deg, ${current.tint[0]}, ${current.tint[1]})` : undefined }}>
          {sounding ? <span className="eq" aria-hidden="true"><i /><i /><i /></span> : !current && <Note size={18} />}
        </button>
        <div className="music-text">
          <strong>{current ? current.name : 'Focus sounds'}</strong>
          <small>{current ? (paused && playing ? 'Paused for your break' : spotify ? 'Spotify · instrumental' : 'Focus sounds · instrumental') : 'Off · tap to choose'}</small>
        </div>
        <button className="round-btn" aria-label={playing ? 'Pause' : 'Play'} onClick={play}>{playing ? <Pause size={16} /> : <Play size={16} />}</button>
        <button className="round-btn plain" aria-label="Next sound" disabled={current === null}
          onClick={() => setTrack(((track ?? 0) + 1) % list.length)}><Skip size={16} /></button>
      </div>
    </div>
  )
}
