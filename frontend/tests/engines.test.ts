// Unit tests for the adaptive engines, using the worked examples in Chapter 4.8 of the report.
// Run with: npm test
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  buildQueue, classify, FSRS, intervalDays, nextTier, posterior, previewIntervals, priority, retrievability, schedule,
  selectCards, updateMastery, type Memory, type Rating,
} from '../src/learning/engines.ts'

const DAY = 86_400_000
const T0 = Date.UTC(2027, 1, 1, 9)
const near = (a: number, b: number, eps: number) => assert.ok(Math.abs(a - b) <= eps, `${a} is not within ${eps} of ${b}`)

// ---------- BKT, Section 4.8.4 ----------

test('BKT: Good from P(L0) = 0.30 gives posterior 0.66 and mastery 0.71', () => {
  near(posterior(0.3, true), 0.27 / 0.41, 1e-9)
  near(updateMastery(0.3, 'good'), 0.71, 0.005)
})

test('BKT: Again from P(L0) = 0.30 gives posterior 0.05 and mastery 0.19', () => {
  near(posterior(0.3, false), 0.03 / 0.59, 1e-9)
  near(updateMastery(0.3, 'again'), 0.19, 0.005)
})

test('BKT: Hard, Good and Easy are all correct observations (Table 4.13)', () => {
  assert.equal(updateMastery(0.5, 'hard'), updateMastery(0.5, 'good'))
  assert.equal(updateMastery(0.5, 'good'), updateMastery(0.5, 'easy'))
})

test('BKT: clamped to 0.001–0.999, so one rating can always move it (NFR6)', () => {
  for (const p of [0.001, 0.5, 0.999]) for (const r of ['again', 'hard', 'good', 'easy'] as Rating[]) {
    const m = updateMastery(p, r)
    assert.ok(m >= 0.001 && m <= 0.999)
  }
  assert.ok(updateMastery(0.999, 'again') < 0.999)
  assert.ok(updateMastery(0.001, 'good') > 0.001)
})

// ---------- Support levels and tiers, Section 4.8.5 ----------

test('Support: thresholds of Table 3.8', () => {
  assert.equal(classify(0.39, []), 'struggling')
  assert.equal(classify(0.4, []), 'progressing')
  assert.equal(classify(0.949, []), 'progressing')
  assert.equal(classify(0.95, []), 'mastered')
})

test('Support: Again on two of the last three cards is Struggling even at high mastery', () => {
  assert.equal(classify(0.97, ['good', 'again', 'good', 'again']), 'struggling')
  assert.equal(classify(0.97, ['again', 'again', 'good', 'good', 'good']), 'mastered')
})

test('Tiers: +1 when Mastered, −1 when Struggling, at most once every three ratings, within 1–5', () => {
  let s = { tier: 2, sinceChange: 0 }
  s = nextTier(s, 'mastered'); assert.equal(s.tier, 2)
  s = nextTier(s, 'mastered'); assert.equal(s.tier, 2)
  s = nextTier(s, 'mastered'); assert.deepEqual(s, { tier: 3, sinceChange: 0 })
  assert.equal(nextTier({ tier: 1, sinceChange: 5 }, 'struggling').tier, 1)
  assert.equal(nextTier({ tier: 5, sinceChange: 5 }, 'mastered').tier, 5)
  assert.equal(nextTier({ tier: 3, sinceChange: 9 }, 'progressing').tier, 3)
  assert.equal(nextTier({ tier: 3, sinceChange: 2 }, 'struggling').tier, 2)
})

// ---------- FSRS, Section 4.8.3 ----------

test('FSRS: a card with S = 5 has R ≈ 0.90 after five days, so it is due on day five', () => {
  const m: Memory = { difficulty: 5, stability: 5, lastReview: T0, due: T0, reps: 1, lapses: 0 }
  near(retrievability(m, T0 + 5 * DAY), 0.9, 0.001)
  assert.equal(intervalDays(5), 5)
})

test('FSRS: a new card starts at S0(G) = w0…w3 and D0(G) = w4 − (G − 3) · w5', () => {
  const w = FSRS.w
  const ratings: Rating[] = ['again', 'hard', 'good', 'easy']
  ratings.forEach((r, i) => {
    const m = schedule(null, r, T0)
    near(m.stability, w[i], 1e-9)
    near(m.difficulty, Math.min(10, Math.max(1, w[4] - (i + 1 - 3) * w[5])), 1e-9)
    assert.equal(m.due, T0 + Math.max(1, Math.round(w[i])) * DAY)
  })
})

test('FSRS: intervals are whole days, at least one, and ordered Again ≤ Hard ≤ Good ≤ Easy', () => {
  const iv = previewIntervals(null, T0)
  assert.ok(iv.again >= 1 && iv.again <= iv.hard && iv.hard <= iv.good && iv.good <= iv.easy)
  for (const d of Object.values(iv)) assert.equal(d, Math.round(d))
})

test('FSRS: Good reviews on time make the interval grow; Again shrinks it', () => {
  let m = schedule(null, 'good', T0)
  let last = 0
  for (let i = 0; i < 5; i++) {
    const days = (m.due - m.lastReview) / DAY
    assert.ok(days > last, `interval ${days} did not grow from ${last}`)
    last = days
    m = schedule(m, 'good', m.due)
  }
  const lapse = schedule(m, 'again', m.due)
  assert.ok(lapse.stability < m.stability)
  assert.ok(lapse.due - lapse.lastReview < m.due - m.lastReview)
  assert.equal(lapse.lapses, 1)
})

test('FSRS: difficulty goes up after Again and down after Easy, staying within 1–10', () => {
  const m = schedule(null, 'good', T0)
  assert.ok(schedule(m, 'again', m.due).difficulty > m.difficulty)
  assert.ok(schedule(m, 'easy', m.due).difficulty < m.difficulty)
  let x = m
  for (let i = 0; i < 30; i++) { x = schedule(x, i % 2 ? 'again' : 'easy', x.due); assert.ok(x.difficulty >= 1 && x.difficulty <= 10) }
})

test('FSRS: a late review grows stability more than an on-time one (lower R)', () => {
  const m = schedule(schedule(null, 'good', T0), 'good', T0 + 3 * DAY)
  const onTime = schedule(m, 'good', m.due)
  const late = schedule(m, 'good', m.due + 20 * DAY)
  assert.ok(late.stability > onTime.stability)
})

// ---------- Review queue, Section 4.8.6 ----------

test('Queue: only due cards, lowest R first, +0.2 for a Struggling topic, capped at the target', () => {
  const mem = (daysAgo: number, s: number): Memory => ({ difficulty: 5, stability: s, lastReview: T0 - daysAgo * DAY, due: T0 - DAY, reps: 1, lapses: 0 })
  const a = { id: 1, memory: mem(3, 10), struggling: false } // R high
  const b = { id: 2, memory: mem(30, 3), struggling: false } // R low
  const c = { id: 3, memory: mem(3, 10), struggling: true } // R high, struggling
  const notDue = { id: 4, memory: { ...mem(1, 1), due: T0 + 3 * DAY }, struggling: true }
  near(priority(c, T0) - priority(a, T0), 0.2, 1e-9)
  const q = buildQueue([a, b, c, notDue], T0)
  assert.deepEqual(q.map((x) => x.id), [2, 3, 1])
  assert.equal(buildQueue([a, b, c], T0, 2).length, 2)
})

// ---------- Card selection, Section 4.8.2 ----------

test('Cards: three at the active tier, unseen first, then the nearest lower tier, then higher', () => {
  const cards = [
    { id: 1, tier: 1 }, { id: 2, tier: 2 }, { id: 3, tier: 2 }, { id: 4, tier: 3 }, { id: 5, tier: 4 }, { id: 6, tier: 1 },
  ]
  const seen = (id: number) => id === 2
  assert.deepEqual(selectCards(cards, 2, 'progressing', seen).map((c) => c.id), [3, 2, 1])
  assert.deepEqual(selectCards(cards, 2, 'struggling', seen).map((c) => c.id), [3, 2, 1, 6])
  assert.deepEqual(selectCards(cards, 5, 'mastered', () => false).map((c) => c.id), [5, 4, 2])
})
