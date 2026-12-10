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

test('two devices rating apart are joined without losing a rating', () => {
  // Device A and device B start from the same copy, then each rates offline.
  L.setLearnerOwner('dev-a')
  L.rate({ id: 1, topic: 'Chem' }, 'good', 'popup', null, T0)
  const base = L.learnerNow()
  L.replaceLearner('dev-b', base)
  L.rate({ id: 2, topic: 'Chem' }, 'again', 'review', null, T0 + 1000)
  L.rate({ id: 3, topic: 'Physics' }, 'easy', 'review', null, T0 + 1500)
  const a = L.learnerNow()
  L.setLearnerOwner('dev-b')
  L.rate({ id: 1, topic: 'Chem' }, 'hard', 'review', null, T0 + 2000)
  const b = L.learnerNow()
  const m = L.mergeLearner(a, b)
  assert.equal(m.log.length, 4)
  assert.deepEqual(m.log.map((e) => e.at), [T0, T0 + 1000, T0 + 1500, T0 + 2000])
  // Chem was rated on both sides, so it is worked out again from all three ratings, in order.
  L.setLearnerOwner('dev-ref')
  L.rate({ id: 1, topic: 'Chem' }, 'good', 'popup', null, T0)
  L.rate({ id: 2, topic: 'Chem' }, 'again', 'review', null, T0 + 1000)
  L.rate({ id: 1, topic: 'Chem' }, 'hard', 'review', null, T0 + 2000)
  const ref = L.learnerNow()
  near(m.topics.Chem.mastery, ref.topics.Chem.mastery)
  assert.deepEqual(m.topics.Chem.recent, ref.topics.Chem.recent)
  assert.deepEqual(m.cards['1'].memory, ref.cards['1'].memory)
  assert.ok(m.topics.Physics && m.cards['3'])
  // Joining is the same either way round, and joining again changes nothing.
  assert.deepEqual(L.mergeLearner(b, a), m)
  assert.deepEqual(L.mergeLearner(m, a), m)
})

test('a reset on one device is not undone by the other device’s older ratings', () => {
  L.setLearnerOwner('reset-a')
  L.rate({ id: 7, topic: 'Art' }, 'good', 'popup', null, T0)
  const old = L.learnerNow()
  L.resetTopics(['Art'], () => [], T0 + 5000)
  const m = L.mergeLearner(L.learnerNow(), old)
  assert.equal(m.topics.Art, undefined)
  assert.equal(m.cards['7'], undefined)
  assert.equal(m.log.length, 0)
})

test('what a guest did joins the account they log in to', () => {
  L.setLearnerOwner('guest')
  L.rate({ id: 9, topic: 'Music' }, 'good', 'popup', null, T0)
  L.setLearnerOwner('new-account')
  assert.ok(L.learnerNow().topics.Music)
  L.setLearnerOwner('guest')
  assert.equal(L.learnerNow().log.length, 0)
})

function near(a: number, b: number) { assert.ok(Math.abs(a - b) < 0.005, `${a} vs ${b}`) }

test('the week: focus per day, streak, cards rated, and focus kept through a reset and a merge', () => {
  L.setLearnerOwner('week-a')
  const wed = new Date(2027, 1, 3, 15).getTime() // a Wednesday
  const mon = L.weekStart(wed)
  assert.equal(new Date(mon).getDay(), 1)
  L.logFocus(25, mon + 10 * 3600_000) // Monday
  L.logFocus(25, wed - 3 * 3600_000) // Wednesday
  L.logFocus(25, wed - 3600_000)
  L.logFocus(25, mon - 2 * DAY) // the Saturday before: last week
  L.rate({ id: 50, topic: 'Geo' }, 'good', 'review', null, wed - 2 * DAY + 3600_000) // Monday
  L.rate({ id: 51, topic: 'Geo' }, 'again', 'review', null, wed - DAY) // Tuesday
  L.logInterrupted(wed - 1800_000)
  const a = L.activity(L.learnerNow(), wed)
  assert.equal(a.focusToday, 50)
  assert.deepEqual(a.focusWeek, [25, 0, 50, 0, 0, 0, 0])
  assert.deepEqual(a.studiedWeek, [true, true, true, false, false, false, false])
  assert.equal(a.streak, 3) // Monday to Wednesday; the Sunday before has nothing
  assert.equal(a.cardsWeek, 2)
  assert.equal(a.ratingsWeek.again, 1)
  assert.equal(a.pomodorosWeek, 3)
  assert.equal(a.resetsWeek, 1)
  // With nothing yet today, yesterday's run still counts.
  assert.equal(L.activity(L.learnerNow(), wed + DAY).streak, 3)
  // Resetting learning progress keeps the record of focus time.
  const before = L.learnerNow()
  L.resetTopics()
  assert.equal(L.activity(L.learnerNow(), wed).focusToday, 50)
  // Focus logged on another device joins in a merge, without doubling what both have.
  const other = { ...before, focus: [...(before.focus ?? []), { at: wed - 600_000, min: 25 }] }
  const m = L.mergeLearner(L.learnerNow(), other)
  assert.equal(L.activity(m, wed).focusToday, 75)
})

test('study on each note: reading time per part, focus sessions per note, and the totals so far', () => {
  L.setLearnerOwner('note-a')
  const at = new Date(2027, 1, 3, 15).getTime()
  // Note 7's parts are 700 and 701; note 8's part is 800.
  L.addReading({ 700: 95, 701: 40 })
  L.addReading({ 700: 30, 800: 12 })
  L.logFocus(25, at - 3600_000, { note: 7, part: 700 })
  L.logFocus(25, at - 1800_000, { note: 7, part: 701 })
  L.logFocus(25, at - 600_000, { note: 8, part: 800 })
  L.logFocus(25, at - 300_000) // nothing open
  assert.equal(L.readingOf(L.learnerNow(), 700), 125)
  assert.deepEqual(L.noteStudy(L.learnerNow(), 7, [700, 701]), { readSecs: 165, pomodoros: 2, focusMin: 50 })
  assert.deepEqual(L.noteStudy(L.learnerNow(), 8, [800]), { readSecs: 12, pomodoros: 1, focusMin: 25 })
  // A reset focus interval takes its reading back, never below zero.
  L.addReading({ 701: -60 })
  assert.equal(L.readingOf(L.learnerNow(), 701), 0)
  // Totals for the dashboard (O5).
  L.rate({ id: 90, topic: 'Bio' }, 'good', 'popup', null, at - 100_000)
  L.rate({ id: 91, topic: 'Bio' }, 'again', 'popup', null, at - 90_000)
  L.rate({ id: 92, topic: 'Bio' }, 'easy', 'popup', null, at - 80_000)
  L.rate({ id: 93, topic: 'Bio' }, 'hard', 'popup', null, at - 70_000)
  const a = L.activity(L.learnerNow(), at)
  assert.equal(a.focusTotal, 100)
  assert.equal(a.sessions, 4)
  assert.equal(a.accuracy, 0.75)
  // Reading time survives a progress reset and a merge keeps the larger count.
  L.resetTopics()
  assert.equal(L.readingOf(L.learnerNow(), 700), 125)
  const other = { ...L.learnerNow(), reading: { 700: 150, 900: 5 } }
  const m = L.mergeLearner(L.learnerNow(), other)
  assert.equal(L.readingOf(m, 700), 150)
  assert.equal(L.readingOf(m, 800), 12)
  assert.equal(L.readingOf(m, 900), 5)
})

test('the study streak counts days in a row with a full focus cycle, keeps them through a reset and joins them across devices', () => {
  L.setLearnerOwner('streak-a')
  const now = new Date(2026, 11, 10, 15).getTime()
  assert.equal(L.studyStreak(L.learnerNow(), now), 0)
  L.logCycle(now - 2 * DAY)
  L.logCycle(now - DAY)
  assert.equal(L.studyStreak(L.learnerNow(), now), 2, 'today has no cycle yet, so the streak runs to yesterday')
  L.logCycle(now - 3600_000)
  L.logCycle(now - 60_000)
  assert.equal(L.studyStreak(L.learnerNow(), now), 3, 'two cycles on one day count once')
  assert.equal(L.studyStreak(L.learnerNow(), now + 2 * DAY), 0, 'a day without a full cycle breaks it')
  L.resetTopics()
  assert.equal(L.studyStreak(L.learnerNow(), now), 3, 'a topic reset keeps the streak')
  const a = L.learnerNow()
  const b = { ...a, cycles: [now - 3 * DAY] }
  assert.equal(L.studyStreak(L.mergeLearner(a, b), now), 4)
})
