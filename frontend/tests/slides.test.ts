// Slide text for Lecture mode: table rows, the material sent to the explainer, term lookups and the device's slide summary.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { definitionScore, fromTable, rowText, slideMaterial, slideSentences, summarizeSlide } from '../src/lib/slideText.ts'
import type { SlideText } from '../src/lib/extract.ts'
import { explainTerm, type Ai } from '../functions/lib/cards.ts'

const table: SlideText = {
  title: 'Page replacement policies',
  bullets: ['A page fault happens when a process touches a page that is not in memory.'],
  tables: [[['Policy', 'Idea', 'Weakness'], ['FIFO', 'Evict the oldest page', "Belady's anomaly"], ['LRU', 'Evict the least recently used page', 'Costly to track exactly']]],
  notes: 'LRU is usually the best in practice.',
}
const nested: SlideText = {
  title: 'Virtual memory',
  bullets: ['Virtual memory gives each process its own address space.', 'Addresses are translated by the MMU', 'A page table maps virtual pages to physical frames', 'Paging lets programs use more memory than is installed.'],
  depth: [0, 1, 1, 0],
}

test('a table row reads as a sentence with its headers', () => {
  assert.equal(rowText(['Policy', 'Idea', 'Weakness'], ['LRU', 'Evict the least recently used page', 'Costly']), 'LRU: Idea – Evict the least recently used page; Weakness – Costly')
  assert.equal(rowText([], ['a', '', 'b']), 'a · b')
  assert.equal(rowText(['x', 'y'], ['', '']), '')
})

test('the explainer gets the points with their indents, the table rows and the notes', () => {
  const m = slideMaterial({ ...nested, notes: 'Stress the MMU.' })
  assert.match(m, /^Virtual memory\n- Virtual memory gives/)
  assert.match(m, /\n {2}- Addresses are translated by the MMU/)
  assert.match(m, /Lecturer's notes: Stress the MMU\./)
  assert.match(slideMaterial(table), /- FIFO: Idea – Evict the oldest page; Weakness – Belady's anomaly/)
})

test('sentences remember where on the slide they came from', () => {
  const xs = slideSentences(table)
  assert.ok(xs.some((x) => x.where === 'table' && x.text.startsWith('LRU:')))
  assert.ok(xs.some((x) => x.where === 'notes' && x.text === 'LRU is usually the best in practice.'))
})

test('a defining sentence scores above one that only uses the term', () => {
  const def = definitionScore('thrashing', 'Thrashing is when the system spends more time swapping pages than running processes.')
  const use = definitionScore('thrashing', 'The working set model helps to stop thrashing in busy systems.')
  const colon = definitionScore('TLB', 'TLB: a small cache of recent address translations')
  assert.ok(def > use && colon > use)
  assert.equal(definitionScore('swap', 'Nothing related here.'), 0)
})

test('a term naming a table row or column is read back from the table', () => {
  assert.equal(fromTable('lru', table), 'LRU: Idea – Evict the least recently used page; Weakness – Costly to track exactly')
  assert.equal(fromTable('Weakness', table), "Weakness: FIFO – Belady's anomaly; LRU – Costly to track exactly")
  assert.equal(fromTable('page', table), null)
})

test('the device summary folds sub-points into their point and reads the table', () => {
  const s = summarizeSlide(nested)
  assert.equal(s.points.length, 2)
  assert.match(s.points[0].point, /address space — Addresses are translated by the MMU; A page table maps/)
  assert.match(s.summary, /^This slide is about virtual memory\. Virtual memory gives each process its own address space\./)
  const t = summarizeSlide(table)
  assert.match(t.summary, /The table compares FIFO and LRU by idea and weakness\./)
  assert.match(t.summary, /Your lecturer adds: LRU is usually the best in practice\./)
  assert.equal(t.points.length, 3)
})

test('the slide explainer keeps only key points tied to a line on the slide', async () => {
  const db = { prepare: () => ({ bind() { return this }, first: async () => null, run: async () => ({}) }) }
  const ai: Ai = { run: async () => ({ response: { found: true, summary: 'Virtual memory gives every process its own view of memory.', points: [
    { point: 'Each process gets its own addresses.', quote: 'Virtual memory gives each process its own address space.' },
    { point: 'Made up.', quote: 'Segmentation is better than paging.' },
  ] } }) }
  const r = await explainTerm({ AI: ai }, db as never, 'u1', { slide: true, material: slideMaterial(nested), context: '' }) as { found: boolean; points: unknown[] }
  assert.equal(r.found, true)
  assert.equal(r.points.length, 1)
})
