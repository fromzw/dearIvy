// Marking typed answers (FR7), review reminders (E3) and the marks kept for the topic details (FR15).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { bandScore, overlapScore, stem, toRating } from '../src/lib/grade.ts'
import { reminderDue } from '../src/hooks/useReviewReminder.ts'
import { readMark } from '../functions/lib/grade.ts'

const mem = new Map<string, string>()
Object.assign(globalThis, {
  localStorage: { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) },
})
const L = await import('../src/learning/learner.ts')

test('word endings don’t stop an answer from matching', () => {
  assert.equal(stem('recalling'), stem('recall'))
  assert.equal(stem('memories'), 'memory')
  const model = 'The act of recalling information from memory.'
  assert.ok(overlapScore(model, 'recall info from memory') > overlapScore(model, 'reading the notes again'))
})

test('a grader’s score always agrees with its verdict', () => {
  assert.equal(toRating(bandScore('correct', 0.2), 60, 'a b c'), 'good')
  assert.equal(toRating(bandScore('partial', 0.99), 60, 'a b c'), 'hard')
  assert.equal(toRating(bandScore('incorrect', 0.9), 60, 'a b c'), 'again')
  assert.equal(toRating(bandScore('correct', 1), 2, 'a b c'), 'easy') // quick and correct
})

test('the grader’s reply is read only when it is a real mark', () => {
  assert.deepEqual(readMark({ response: '{"verdict":"partial","score":0.5,"feedback":"Mention memory."}' }), { verdict: 'partial', score: 0.5, feedback: 'Mention memory.' })
  assert.equal(readMark({ response: '{"verdict":"great"}' }), null)
  assert.equal(readMark({ response: 'not json' }), null)
  assert.equal(readMark({ verdict: 'correct', score: 7, feedback: '' })?.score, 1)
})

test('the review reminder comes once a day, after the chosen time, only with cards due', () => {
  const evening = new Date(2027, 1, 3, 19, 30)
  assert.equal(reminderDue(true, '19:00', 4, evening, null), true)
  assert.equal(reminderDue(true, '21:00', 4, evening, null), false) // too early
  assert.equal(reminderDue(true, '19:00', 0, evening, null), false) // nothing due
  assert.equal(reminderDue(false, '19:00', 4, evening, null), false) // switched off
  assert.equal(reminderDue(true, '19:00', 4, evening, '2027-02-03'), false) // already reminded today
})

test('each rating keeps the typed answer, its score and its grader for the topic details', () => {
  L.setLearnerOwner('marks-a')
  const at = new Date(2027, 1, 3, 12).getTime()
  L.rate({ id: 9001, topic: 'Memory' }, 'hard', 'review', 8000, at, { score: 0.61234, answer: 'recall from memory', by: 'model' })
  L.rate({ id: 9002, topic: 'Memory' }, 'again', 'popup', 3000, at + 1000, { score: 0, answer: '', by: 'words' })
  const log = L.learnerNow().log.filter((e) => e.topic === 'Memory')
  assert.deepEqual(log.map((e) => [e.rating, e.score, e.answer, e.by]), [['hard', 0.61, 'recall from memory', 'model'], ['again', 0, '', 'words']])
  assert.ok(log[1].mastery < log[0].mastery)
})
