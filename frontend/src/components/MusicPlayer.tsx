import { useEffect, useRef, useState } from 'react'
import { audioRunning, playFile, playSound, setVolume as engineVolume, stopSound, unlockAudio, type SoundId } from '../audio/engine'
import { focusSounds } from '../data/sample'
import { Note, Pause, Play, Plus, Skip, Volume } from './Icons'

interface Track { id: string; name: string; kind: string; tint: readonly string[]; url?: string }

interface Props {
  onBreak: boolean
  musicInBreaks: boolean
}

/**
 * Zone 4: focus sounds (Section 4.2.5). Off by default; the art opens the sound list.
 * Built-in sounds are generated live (audio/engine.ts). Students can add their own files,
 * which stay on their device as blob URLs for this visit.
 */
export function MusicPlayer({ onBreak, musicInBreaks }: Props) {
  const [own, setOwn] = useState<Track[]>([])
  const [trackId, setTrackId] = useState<string | null>(null)
  const [playing, setPlaying] = useState(false)
  const [open, setOpen] = useState(false)
  const [volume, setVolume] = useState(60)
  const ref = useRef<HTMLDivElement>(null)
  const file = useRef<HTMLInputElement>(null)

  const list: Track[] = [...focusSounds, ...own]
  const current = list.find((t) => t.id === trackId) ?? null
  const held = onBreak && !musicInBreaks
  const sounding = playing && !held && current !== null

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
  useEffect(() => engineVolume(volume / 100), [volume])

  // If the browser still holds sound back a moment after Play, say so instead of looking broken.
  const [blocked, setBlocked] = useState(false)
  useEffect(() => {
    if (!sounding) { setBlocked(false); return }
    const id = window.setTimeout(() => setBlocked(!audioRunning()), 900)
    return () => window.clearTimeout(id)
  }, [sounding, current?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const pick = (id: string) => { unlockAudio(); setTrackId(id); setPlaying(true); setOpen(false) }
  const toggle = () => {
    unlockAudio()
    if (!current) return pick(list[0].id)
    setPlaying(!playing)
  }
  const skip = () => {
    unlockAudio()
    const i = list.findIndex((t) => t.id === trackId)
    setTrackId(list[(i + 1) % list.length].id)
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
      {open && (
        <div className="glass music-list" role="menu" aria-label="Study music">
          <p className="list-label">Study music · all instrumental</p>
          <div className="music-scroll">
            {list.map((s) => (
              <button key={s.id} role="menuitemradio" aria-checked={trackId === s.id} className={`music-item ${trackId === s.id ? 'on' : ''}`} onClick={() => pick(s.id)}>
                <span className="art sm" style={{ background: `linear-gradient(135deg, ${s.tint[0]}, ${s.tint[1]})` }}>
                  {trackId === s.id && sounding && <span className="eq sm" aria-hidden="true"><i /><i /><i /></span>}
                </span>
                <span className="mi-text"><span>{s.name}</span><small>{s.kind}</small></span>
              </button>
            ))}
          </div>
          <input ref={file} type="file" accept="audio/*" multiple hidden onChange={(e) => { if (e.target.files) addFiles(e.target.files); e.target.value = '' }} />
          <button className="music-item add" onClick={() => file.current?.click()}><span className="art sm"><Plus size={14} /></span> Add your own music…</button>
          {trackId !== null && (
            <button className="music-item muted" onClick={() => { setTrackId(null); setPlaying(false); setOpen(false) }}>Turn sounds off</button>
          )}
          <label className="volume">
            <Volume size={16} />
            <input type="range" min={0} max={100} value={volume} onChange={(e) => setVolume(+e.target.value)} aria-label="Volume" />
          </label>
        </div>
      )}
      <div className={`glass music ${sounding ? 'is-playing' : ''}`}>
        <button className={`art ${sounding ? 'playing' : ''}`} aria-label="Choose a focus sound" aria-expanded={open} onClick={() => setOpen(!open)}
          style={{ background: current ? `linear-gradient(135deg, ${current.tint[0]}, ${current.tint[1]})` : undefined }}>
          {sounding ? <span className="eq" aria-hidden="true"><i /><i /><i /></span> : <Note size={18} />}
        </button>
        <div className="music-text">
          <strong>{current ? current.name : 'Study music'}</strong>
          <small>{blocked ? 'Sound is blocked · tap play again' : current ? (playing && held ? 'Paused for your break' : current.kind) : 'Off · tap to choose'}</small>
        </div>
        <button className="round-btn" aria-label={playing ? 'Pause' : 'Play'} onClick={toggle}>{playing ? <Pause size={16} /> : <Play size={16} />}</button>
        <button className="round-btn plain" aria-label="Next sound" disabled={current === null} onClick={skip}><Skip size={16} /></button>
      </div>
    </div>
  )
}
