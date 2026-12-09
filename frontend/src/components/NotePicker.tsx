import { useEffect, useRef } from 'react'
import { MY_NOTES, type Material } from '../data/library'
import { kindName } from '../lib/extract'
import { Check, Doc, Upload } from './Icons'

interface Props {
  current: number // id of the note open now
  files: Material[]
  onPick: (m: Material) => void
  onUpload: () => void
  onClose: () => void
}

/** Lets the student choose which of their notes to open while they focus. */
export function NotePicker({ current, files, onPick, onUpload, onClose }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    ref.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    const onDown = (e: MouseEvent) => {
      const t = e.target as HTMLElement
      if (!ref.current?.contains(t) && !t.closest('[data-picker-toggle]')) onClose()
    }
    window.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onDown)
    return () => { window.removeEventListener('keydown', onKey); document.removeEventListener('mousedown', onDown) }
  }, [onClose])

  const shown = files.filter((m) => m.status !== 'failed')
  return (
    <div className="glass note-picker" ref={ref} role="dialog" aria-label="Choose notes to open">
      <p className="section-label">{shown.length ? 'Your notes' : 'No notes yet'}</p>
      {shown.map((m) => {
        const ready = m.status === 'ready' && m.sections.length > 0
        return (
          <button key={m.id} className={`picker-item ${m.num === current ? 'on' : ''}`} disabled={!ready} onClick={() => onPick(m)}>
            <Doc size={18} />
            <span className="note-text">
              <strong>{m.title}</strong>
              <small>{ready ? `${m.topic === MY_NOTES ? kindName[m.kind] : m.topic} · ${m.sections.length} part${m.sections.length === 1 ? '' : 's'}` : m.step ?? 'Reading…'}</small>
            </span>
            {m.num === current && <Check size={16} />}
          </button>
        )
      })}
      <button className="picker-item upload" onClick={onUpload}><Upload size={18} /><span className="note-text"><strong>Upload notes</strong></span></button>
    </div>
  )
}
