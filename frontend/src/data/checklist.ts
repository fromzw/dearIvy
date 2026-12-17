// The study checklist: a simple to-do list of what to study, saved in this browser.

export interface Task { id: string; text: string; done: boolean; doneAt?: number }

const KEY = 'dearivy.checklist.v1'

export function loadTasks(): Task[] {
  try {
    const xs = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    if (!Array.isArray(xs)) return []
    return xs.filter((t) => t && typeof t.text === 'string' && t.text.trim())
      .map((t, i): Task => {
        const out: Task = { id: typeof t.id === 'string' ? t.id : `t${i}`, text: t.text.slice(0, 200), done: !!t.done }
        if (typeof t.doneAt === 'number') out.doneAt = t.doneAt
        return out
      })
  } catch { return [] }
}

export function saveTasks(xs: Task[]) {
  try { localStorage.setItem(KEY, JSON.stringify(xs)) } catch { /* storage full or blocked */ }
}

const newId = () => `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`

// small helpers so the page and the tests use the same logic
export const addTask = (xs: Task[], text: string): Task[] => {
  const t = text.trim().slice(0, 200)
  return t ? [...xs, { id: newId(), text: t, done: false }] : xs
}
export const toggleTask = (xs: Task[], id: string, now = Date.now()): Task[] =>
  xs.map((t) => {
    if (t.id !== id) return t
    const { doneAt: _, ...rest } = t
    return t.done ? { ...rest, done: false } : { ...rest, done: true, doneAt: now }
  })
export const removeTask = (xs: Task[], id: string): Task[] => xs.filter((t) => t.id !== id)
export const clearDone = (xs: Task[]): Task[] => xs.filter((t) => !t.done)
export const moveTask = (xs: Task[], id: string, by: -1 | 1): Task[] => {
  const i = xs.findIndex((t) => t.id === id), j = i + by
  if (i < 0 || j < 0 || j >= xs.length) return xs
  const out = [...xs]
  ;[out[i], out[j]] = [out[j], out[i]]
  return out
}
