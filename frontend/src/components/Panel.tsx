import { useEffect, type ReactNode } from 'react'
import { Close } from './Icons'

/** A menu page: a glass panel in the centre while the corner zones and dock stay in place (Section 4.2.4). */
export function Panel({ title, onClose, wide, children }: { title: ReactNode; onClose: () => void; wide?: boolean; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !(e.target as HTMLElement).closest('input') && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <section className={`glass panel ${wide ? 'wide' : ''}`} aria-labelledby="panel-title">
      <header className="panel-head">
        <h2 id="panel-title" className="display">{title}</h2>
        <button className="icon-btn sm glass" aria-label="Close" onClick={onClose}><Close size={18} /></button>
      </header>
      <div className="panel-body">{children}</div>
    </section>
  )
}
