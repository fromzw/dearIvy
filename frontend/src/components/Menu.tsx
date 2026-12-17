import { useEffect, useRef } from 'react'
import type { Page } from '../prefs'
import { Bars, Doc, Download, Grid, ListCheck, Lock, Phone, Sliders, User } from './Icons'

const items: { page: Page; label: string; Icon: typeof Grid; note?: string }[] = [
  { page: 'dashboard', label: 'Dashboard', Icon: Grid },
  { page: 'checklist', label: 'Study checklist', Icon: ListCheck },
  { page: 'notes', label: 'Notes & cards', Icon: Doc },
  { page: 'reports', label: 'Reports', Icon: Bars, note: 'Weekly' },
  { page: 'phone', label: 'Phone focus mode', Icon: Phone },
  { page: 'settings', label: 'Settings', Icon: Sliders },
  { page: 'account', label: 'Account', Icon: User },
]

interface Props {
  page: Page | null
  notes: Partial<Record<Page, string>>
  onPick: (p: Page) => void
  onClose: () => void
  onInstall?: () => void
  locked?: boolean // during a focus interval every page is locked (except the checklist)
}

/** The menu in zone 1 (Figure 4.6). Pages open as a glass panel in the centre. */
export function Menu({ page, notes, onPick, onClose, onInstall, locked = false }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    ref.current?.querySelector<HTMLButtonElement>('button')?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    const onDown = (e: MouseEvent) => {
      const t = e.target as HTMLElement
      if (!ref.current?.contains(t) && !t.closest('[data-menu-toggle]')) onClose()
    }
    window.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onDown)
    return () => { window.removeEventListener('keydown', onKey); document.removeEventListener('mousedown', onDown) }
  }, [onClose])

  return (
    <div className="glass menu" ref={ref} role="menu" aria-label="Menu">
      {locked && <p className="menu-locked" role="status"><Lock size={14} /> Locked while you focus. It opens on your break.</p>}
      {items.map(({ page: p, label, Icon, note }) => {
        // the checklist stays open during focus so you can tick things off
        const off = locked && p !== 'checklist'
        return (
          <button key={p} role="menuitem" className={`menu-item ${page === p ? 'on' : ''} ${off ? 'locked' : ''}`} disabled={off} aria-disabled={off}
            onClick={() => onPick(p)}>
            <Icon size={18} />
            <span>{label}</span>
            <small>{off ? <Lock size={12} /> : notes[p] ?? note}</small>
          </button>
        )
      })}
      {onInstall && (
        <button role="menuitem" className="menu-item install" onClick={onInstall}>
          <Download size={18} /><span>Install DearIvy</span><small>App</small>
        </button>
      )}
    </div>
  )
}
