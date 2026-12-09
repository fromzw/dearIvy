// The learner model: one rating updates the card's schedule, the topic's mastery, level and tier, and the log.
// Run with: npm test
import assert from 'node:assert/strict'
import { test } from 'node:test'

const mem = new Map<string, string>()
Object.assign(globalThis, {
  localStorage: { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) },
})
const L = await import('../src/learning/learner.ts')

const DAY = 86_400_000
const T0 = new Date(2027, 1, 1, 9).getTime()

test('a run of Good ratings reaches Mastered, then the tier goes up after three ratings', () => {
  L.setLearnerOwner('student-a')
  let r = L.rate({ id: 1, topic: 'Biology' }, 'good', 'popup', 1200, T0)
  assert.equal(r.level, 'progressing')
  near(r.mastery, 0.71)
  let n = 1
  while (r.level !== 'mastered') r = L.rate({ id: 1 + (n++ % 3), topic: 'Biology' }, 'good', 'review', null, T0)
  assert.ok(r.firstMastered)
  assert.ok(r.mastery >= 0.95)
  const tiers = [r.tier]
  for (let i = 0; i < 3; i++) tiers.push(L.rate({ id: 2, topic: 'Biology' }, 'good', 'review', null, T0).tier)
  assert.ok(tiers.at(-1)! > tiers[0], `tier did not go up: ${tiers}`)
  const s = L.learnerNow()
  assert.equal(s.log.length, n + 3)
  assert.equal(s.log[0].source, 'popup')
  assert.equal(s.log[0].revealMs, 1200)
})

test('two Agains in the last three make a topic Struggling and its cards come first in the queue', () => {
  L.setLearnerOwner('student-b')
  const catalog = [{ id: 10, topic: 'Maths' }, { id: 20, topic: 'History' }, { id: 30, topic: 'History' }]
  L.rate(catalog[0], 'good', 'popup', null, T0)
  L.rate(catalog[1], 'good', 'popup', null, T0)
  L.rate(catalog[2], 'again', 'popup', null, T0)
  const r = L.rate(catalog[1], 'again', 'popup', null, T0)
  assert.equal(r.level, 'struggling')
  // Ten days later every card is due; History is Struggling, so its cards lead.
  const q = L.reviewQueue(L.learnerNow(), catalog, T0 + 10 * DAY)
  assert.deepEqual(q.map((c) => c.topic), ['History', 'History', 'Maths'])
  // Nothing is due the same day, and cards not yet met are offered as new ones.
  assert.deepEqual(L.reviewQueue(L.learnerNow(), [...catalog, { id: 40, topic: 'Maths' }], T0).map((c) => c.id), [40])
})

test('each student has their own model, and a reset clears mastery, schedules, shown flags and logs', () => {
  L.setLearnerOwner('student-c')
  assert.equal(Object.keys(L.learnerNow().topics).length, 0)
  L.rate({ id: 5, topic: 'Art' }, 'easy', 'popup', null, T0)
  L.markShown(77)
  L.setLearnerOwner('student-a')
  assert.ok(L.learnerNow().topics.Biology)
  L.setLearnerOwner('student-c')
  assert.ok(L.wasShown(L.learnerNow(), 77))
  L.resetTopics(['Art'], () => [77])
  const s = L.learnerNow()
  assert.equal(L.topicOf(s, 'Art').mastery, 0.3)
  assert.equal(L.topicOf(s, 'Art').tier, 1)
  assert.equal(s.cards[5], undefined)
  assert.equal(L.wasShown(s, 77), false)
  assert.equal(s.log.length, 0)
})

function near(a: number, b: number) { assert.ok(Math.abs(a - b) < 0.005, `${a} vs ${b}`) }
