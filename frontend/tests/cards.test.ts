// Card drafting and the checks every drafted card must pass (Section 4.8.1, Tables 4.11 and 4.12).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { accept, check, languageOf, readDrafts, shortTiers, type DraftCard } from '../src/learning/cardRules.ts'
import { draftLocal } from '../src/learning/cards.ts'

const note = [
  'Spaced repetition is a learning technique that reviews material at increasing intervals. It works because each review happens just before the memory fades, so recall strengthens it.',
  'Retrieval practice is the act of recalling information from memory. For example, a student who answers a flashcard without looking at the notes is using retrieval practice.',
  'Massed practice means studying the same material in one long session. Unlike spaced repetition, massed practice gives fast short-term gains but weaker long-term memory.',
  'One advantage of spaced repetition is that it uses less total study time for the same retention. A limitation is that it needs a schedule the student keeps to every day.',
]
const text = note.join('\n')
const good: DraftCard = {
  tier: 1, question: 'What is retrieval practice?', answer: 'The act of recalling information from memory.',
  hint: 'Think about pulling something out of your head.', source: 'Retrieval practice is the act of recalling information from memory.',
}

test('a grounded card passes every check', () => {
  assert.equal(check(good, text, []), null)
})

test('schema: missing fields, a tier outside 1 to 5 and over-long text are rejected', () => {
  assert.equal(check({ ...good, hint: '' }, text, []), 'schema')
  assert.equal(check({ ...good, tier: 6 as 1 }, text, []), 'schema')
  assert.equal(check({ ...good, question: 'x'.repeat(301) }, text, []), 'schema')
})

test('grounding: the source sentence must be in the note, and most of the answer too', () => {
  assert.equal(check({ ...good, source: 'Retrieval practice was invented in 1850 by a German professor.' }, text, []), 'grounding')
  assert.equal(check({ ...good, answer: 'Photosynthesis converts sunlight into chemical energy inside chloroplasts.' }, text, []), 'grounding')
  // Spacing and capitals don't matter.
  assert.equal(check({ ...good, source: '  retrieval   PRACTICE is the act of recalling information from memory' }, text, []), null)
})

test('giveaway: the answer may not appear in the question or the hint', () => {
  assert.equal(check({ ...good, hint: 'It is the act of recalling information from memory.' }, text, []), 'giveaway')
})

test('duplicate: nearly the same question as a kept card is rejected', () => {
  assert.equal(check({ ...good, question: 'What is retrieval practice ?' }, text, [good]), 'duplicate')
})

test('language: a card in another language than the note is rejected', () => {
  assert.equal(languageOf(text), 'english')
  assert.equal(languageOf('什么是提取练习？它是从记忆中回忆信息的行为。'), 'cjk')
  assert.equal(languageOf('Latihan pengambilan ialah perbuatan mengingat maklumat daripada ingatan.'), 'latin')
  const zh = '提取练习是从记忆中回忆信息的行为。间隔重复是一种学习方法。'
  const card: DraftCard = { tier: 1, question: 'What is 提取练习?', answer: '从记忆中回忆信息的行为', hint: 'Think about memory.', source: '提取练习是从记忆中回忆信息的行为' }
  assert.equal(check(card, zh, []), null)
  assert.equal(check({ ...card, question: 'Explain in your own words what this practice means for students', answer: 'Recalling the 信息' }, zh + ' Recalling the', []), 'language')
})

test('readDrafts takes the model output apart and accept() counts the rejections', () => {
  const raw = { cards: [good, { ...good }, { tier: 2, question: 'Why?' }, 'junk'] }
  const drafts = readDrafts(raw)
  assert.equal(drafts.length, 3)
  const { kept, rejected } = accept(drafts, text)
  assert.equal(kept.length, 1)
  assert.equal(rejected.duplicate, 1)
  assert.equal(rejected.schema, 1)
})

test('the device drafts cards at all five tiers from a typical note, and all of them pass the checks', () => {
  const cards = draftLocal('Learning techniques', note)
  const tiers = new Set(cards.map((c) => c.tier))
  for (const t of [1, 2, 3, 4, 5]) assert.ok(tiers.has(t as 1), `tier ${t} missing`)
  for (const c of cards) assert.equal(check(c, text, cards.filter((x) => x !== c && cards.indexOf(x) < cards.indexOf(c))), null, c.question)
  assert.deepEqual(shortTiers(cards).length <= 5, true)
})
