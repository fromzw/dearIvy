// The line filter (ml/linekeep): the app computes the same features as the trainer, and the trained model
// keeps lines worth studying and drops filler.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fillerChance, hashedFeatures, isFiller } from '../src/lib/lineModel.ts'

test('features match the python trainer', () => {
  const cases = JSON.parse(readFileSync(new URL('./fixtures/lineFeatures.json', import.meta.url), 'utf8')) as { line: string; hashed: number[] }[]
  for (const c of cases) assert.deepEqual(hashedFeatures(c.line), c.hashed, c.line)
})

test('the line filter drops filler and keeps what there is to learn', () => {
  for (const line of ['Operation Can I use it?', 'Revision: Can I change it?', 'WORKED EXAMPLE', 'Source: https://www.geeksforgeeks.org/sqa', 'Page 12 of 80', 'Any questions?', 'Click to add text', 'Figure 3.2']) {
    assert.ok(isFiller(line), `${line} (${fillerChance(line).toFixed(2)})`)
  }
  for (const line of ['SQA is the planned work that gives confidence in quality across development and maintenance.', 'Correctness', 'Mutual exclusion', 'F = ma', 'A primary key uniquely identifies each row.', 'What is a deadlock?']) {
    assert.ok(!isFiller(line), `${line} (${fillerChance(line).toFixed(2)})`)
  }
})

test('code, lead-ins and notes from labs and lectures are kept', () => {
  // Lines a first version of the retrained filter dropped from real decks, rewritten for this test.
  for (const line of ['Lists come in three kinds:', 'while (left < right) {', 'print("Hello, world!")', 'NOTE: indexes speed up reads but slow down writes.',
    'Tip: use indexes on columns you search often', 'HTTP runs on port 80 and HTTPS on port 443', 'Merge Sort', 'E = mc²']) {
    assert.ok(!isFiller(line), `${line} (${fillerChance(line).toFixed(2)})`)
  }
})

test('blank lines and stray spaces are never filler by themselves', () => {
  for (const line of ['', '   ', '\u00a0', '\ufeff']) assert.ok(!isFiller(line), JSON.stringify(line))
  assert.equal(fillerChance('Page 3 of 20'), fillerChance('\ufeffPage\u00a03 of\u200320 '))
})
