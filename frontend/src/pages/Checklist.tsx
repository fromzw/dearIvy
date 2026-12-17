import { useState } from 'react'
import { Check, Close } from '../components/Icons'
import { IvyMark } from '../components/IvyMark'
import { addTask, clearDone, moveTask, removeTask, toggleTask, type Task } from '../data/checklist'

/** Study checklist: write down what to get through, tick it off as you go. */
export function Checklist({ tasks, set, onFocus }: { tasks: Task[]; set: (xs: Task[]) => void; onFocus: () => void }) {
  const [draft, setDraft] = useState('')
  const [editing, setEditing] = useState<string | null>(null)
  const done = tasks.filter((t) => t.done).length
  const add = () => { if (draft.trim()) { set(addTask(tasks, draft)); setDraft('') } }
  const rename = (id: string, text: string) => {
    setEditing(null)
    const t = text.trim()
    set(t ? tasks.map((x) => (x.id === id ? { ...x, text: t.slice(0, 200) } : x)) : removeTask(tasks, id))
  }
  return (
    <div className="checklist">
      <form className="cl-add" onSubmit={(e) => { e.preventDefault(); add() }}>
        <input className="site-input" placeholder="Add something to study, e.g. finish chapter 3 notes" value={draft} maxLength={200}
          onChange={(e) => setDraft(e.target.value)} aria-label="New checklist item" />
        <button className="btn btn-accent sm" type="submit" disabled={!draft.trim()}>Add</button>
      </form>

      {tasks.length > 0 && (
        <div className="cl-progress">
          <span className="bar" role="meter" aria-valuenow={done} aria-valuemin={0} aria-valuemax={tasks.length} aria-label="Checklist done">
            <span style={{ width: `${(done / tasks.length) * 100}%` }} />
          </span>
          <small className="muted">{done} of {tasks.length} done</small>
        </div>
      )}

      {!tasks.length ? (
        <p className="ivy-note"><IvyMark mood="welcome" size={18} /> Nothing here yet. Write down what you want to get through today and tick it off as you go.</p>
      ) : (
        <ul className="cl-list">
          {tasks.map((t, i) => (
            <li key={t.id} className={t.done ? 'done' : ''}>
              <button className={`cl-tick ${t.done ? 'on' : ''}`} role="checkbox" aria-checked={t.done} aria-label={t.text}
                onClick={() => set(toggleTask(tasks, t.id))}>{t.done && <Check size={14} />}</button>
              {editing === t.id ? (
                <input className="site-input cl-edit" autoFocus defaultValue={t.text} maxLength={200} aria-label="Edit item"
                  onBlur={(e) => rename(t.id, e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setEditing(null) }} />
              ) : (
                <span className="cl-text" onDoubleClick={() => setEditing(t.id)} title="Double-click to edit">{t.text}</span>
              )}
              <span className="cl-actions">
                <button className="link-btn" aria-label="Move up" disabled={i === 0} onClick={() => set(moveTask(tasks, t.id, -1))}>↑</button>
                <button className="link-btn" aria-label="Move down" disabled={i === tasks.length - 1} onClick={() => set(moveTask(tasks, t.id, 1))}>↓</button>
                <button className="link-btn" aria-label={`Remove ${t.text}`} onClick={() => set(removeTask(tasks, t.id))}><Close size={14} /></button>
              </span>
            </li>
          ))}
        </ul>
      )}

      {tasks.length > 0 && done === tasks.length && <p className="ivy-note"><IvyMark mood="celebrate" size={18} /> All done, nice work! Clear the list and start a new one whenever you like.</p>}

      <div className="panel-actions">
        {done > 0 && <button className="btn btn-ghost" onClick={() => set(clearDone(tasks))}>Clear done</button>}
        <button className="btn btn-accent" onClick={onFocus}>Start focus</button>
      </div>
    </div>
  )
}
