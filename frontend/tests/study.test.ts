// custom timer lengths, study reminders and the study checklist
import assert from 'node:assert/strict'
import { test } from 'node:test'

const mem = new Map<string, string>()
Object.assign(globalThis, {
  localStorage: { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) },
})
const P = await import('../src/lib/studyRules.ts')
const R = await import('../src/hooks/useStudyReminders.ts')
const C = await import('../src/data/checklist.ts')

test('custom timer lengths are kept, and silly ones get clamped', () => {
  assert.equal(P.clampTimer('focusMin', 50), 50)
  assert.equal(P.clampTimer('shortMin', 7.4), 7)
  assert.equal(P.clampTimer('longMin', 500), 90)
  assert.equal(P.clampTimer('longEvery', 0), 1)
  assert.equal(P.clampTimer('focusMin', Number('abc')), null)
})

test('study reminders load cleanly, bad ones are dropped', () => {
  const xs = P.cleanReminders([{ id: 'a', at: '08:30', label: 'maths' }, { at: '25:00' }, { id: 'b', at: '20:00', days: [1, 1, 9, 3], on: false }])
  assert.equal(xs.length, 2)
  assert.deepEqual(xs[0].days, [0, 1, 2, 3, 4, 5, 6])
  assert.deepEqual(xs[1].days, [1, 3])
  assert.equal(xs[1].on, false)
  assert.deepEqual(P.cleanReminders('nope'), [])
})

test('more than one study reminder can go off, once a day each', () => {
  const list = [
    { id: 'a', at: '08:00', days: [0, 1, 2, 3, 4, 5, 6], label: '', on: true },
    { id: 'b', at: '19:00', days: [1, 2, 3, 4, 5], label: 'revision', on: true },
    { id: 'c', at: '19:10', days: [0, 1, 2, 3, 4, 5, 6], label: '', on: false },
  ]
  const wedMorning = new Date(2027, 1, 3, 8, 5) // a Wednesday
  assert.deepEqual(R.remindersDue(list, wedMorning).map((r) => r.id), ['a'])
  assert.deepEqual(R.remindersDue(list, new Date(2027, 1, 3, 19, 12)).map((r) => r.id), ['b']) // c is off
  assert.deepEqual(R.remindersDue(list, wedMorning, { a: '2027-02-03' }), []) // already done today
  assert.deepEqual(R.remindersDue(list, new Date(2027, 1, 3, 10, 0)), []) // too late for 8:00
  assert.deepEqual(R.remindersDue(list, new Date(2027, 1, 6, 19, 1)), []) // saturday, b is weekdays only
  assert.equal(R.nextReminder(list, new Date(2027, 1, 6, 9, 0))?.getDate(), 7) // sunday 8:00 next
  assert.equal(R.nextReminder([], new Date()), null)
})

test('checklist add, tick, move, clear', () => {
  let xs = C.addTask([], '  chapter 3  ')
  xs = C.addTask(xs, 'past paper')
  xs = C.addTask(xs, '   ')
  assert.deepEqual(xs.map((t) => t.text), ['chapter 3', 'past paper'])
  xs = C.toggleTask(xs, xs[0].id, 123)
  assert.equal(xs[0].done, true)
  assert.equal(xs[0].doneAt, 123)
  xs = C.moveTask(xs, xs[1].id, -1)
  assert.equal(xs[0].text, 'past paper')
  xs = C.clearDone(xs)
  assert.deepEqual(xs.map((t) => t.text), ['past paper'])
  C.saveTasks(xs)
  assert.deepEqual(C.loadTasks(), xs)
})
