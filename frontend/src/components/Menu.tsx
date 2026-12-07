import { useEffect, useRef } from 'react'
import type { Page } from '../prefs'
import { Bars, Doc, Download, Grid, Lock, Phone, Sliders, User } from './Icons'

const items: { page: Page; label: string; Icon: typeof Grid; note?: string }[] = [
  { page: 'dashboard', label: 'Dashboard', Icon: Grid },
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
  locked?: Page[] // pages that can't be used right now (Settings during focus)
}

/** The menu in zone 1 (Figure 4.6). Pages open as a glass panel in the centre. */
export function Menu({ page, notes, onPick, onClose, onInstall, locked = [] }: Props) {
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
      {items.map(({ page: p, label, Icon, note }) => {
        const isLocked = locked.includes(p)
        return (
          <button key={p} role="menuitem" className={`menu-item ${page === p ? 'on' : ''} ${isLocked ? 'locked' : ''}`} onClick={() => onPick(p)}
            title={isLocked ? `${label} is locked during focus` : undefined}>
            <Icon size={18} />
            <span>{label}</span>
            <small>{isLocked ? <><Lock size={12} /> During focus</> : notes[p] ?? note}</small>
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
