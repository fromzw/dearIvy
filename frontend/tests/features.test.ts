// The spoiler lock in Ivy's chat (Section 4.6.6) and the daily review limit (FR13).
import assert from 'node:assert/strict'
import { test } from 'node:test'

const mem = new Map<string, string>()
Object.assign(globalThis, {
  localStorage: { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) },
})
const chat = await import('../src/data/chatApi.ts')
const L = await import('../src/learning/learner.ts')

const ctx = { now: new Date(), reviewsDue: 3, nextPart: 'Spacing', topics: [], focusMin: 0 }
const card = { question: 'What is retrieval practice?', answer: 'The act of recalling information from memory.', topic: 'Learning', hint: 'Think about pulling it out of your head.' }

test('Ivy keeps a hidden card’s answer locked, gives its hint, and answers once it is revealed', async () => {
  chat.setNotePassages([{ text: 'Retrieval practice is the act of recalling information from memory.', source: 'Learning · Retrieval' }])
  const locked = await chat.askIvy('what is retrieval practice', { ...ctx, hiddenCard: card })
  assert.match(locked.text, /secret|hidden/i)
  assert.doesNotMatch(locked.text, /recalling information/)
  const hint = await chat.askIvy('give me a hint', { ...ctx, hiddenCard: card })
  assert.match(hint.text, /pulling it out/)
  const open = await chat.askIvy('what is retrieval practice', { ...ctx, hiddenCard: null })
  assert.match(open.text, /recalling information from memory/)
})

test('the daily review limit caps due and new cards together', () => {
  L.setLearnerOwner('limit-a')
  const at = new Date(2027, 1, 3, 12).getTime()
  const catalog = Array.from({ length: 40 }, (_, i) => ({ id: 2000 + i, topic: 'T' }))
  // 30 cards seen two weeks ago with Again, so they are due now.
  for (const c of catalog.slice(0, 30)) L.rate(c, 'again', 'review', null, at - 14 * 86_400_000)
  assert.equal(L.reviewQueue(L.learnerNow(), catalog, at, 20).length, 20)
  assert.equal(L.reviewQueue(L.learnerNow(), catalog, at, 50).length, 40) // 30 due + 10 new
  assert.equal(L.reviewQueue(L.learnerNow(), catalog, at, 35).length, 35)
})
