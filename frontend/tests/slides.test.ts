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

test('a slide becomes the diagram its structure suggests', async () => {
  const { diagramFromSlide, shortLabel } = await import('../src/lib/slideText.ts')
  assert.equal(shortLabel('Thrashing is when the system spends more time swapping'), 'Thrashing')
  assert.equal(shortLabel('LRU: evict the least recently used page'), 'LRU')
  const mind = diagramFromSlide(nested)
  assert.equal(mind?.type, 'mindmap')
  if (mind?.type === 'mindmap') { assert.equal(mind.branches.length, 2); assert.equal(mind.branches[0].children?.length, 2) }
  assert.equal(diagramFromSlide(table)?.type, 'compare')
  const chart = diagramFromSlide({ title: 'Cache speed', bullets: [], tables: [[['Level', 'Latency'], ['L1', '1 ns'.replace(' ns', '')], ['L2', '4'], ['RAM', '100']]] })
  assert.equal(chart?.type, 'chart')
  if (chart?.type === 'chart') assert.deepEqual(chart.bars.map((b) => b.value), [1, 4, 100])
  const flow = diagramFromSlide({ title: 'Three-way handshake', bullets: ['A client sends SYN to open a connection', 'The server replies with SYN-ACK', 'The client answers ACK and data can flow'] })
  assert.equal(flow?.type, 'flow')
  const cyc = diagramFromSlide({ title: 'The water cycle', bullets: ['First water evaporates', 'Then it condenses into clouds', 'Finally rain falls and the cycle repeats'] })
  assert.equal(cyc?.type, 'cycle')
  if (cyc?.type === 'cycle') assert.equal(cyc.steps[0].label, 'Water evaporates')
})

test('a drawn diagram keeps only parts tied to the slide', async () => {
  const { checkDiagram } = await import('../functions/lib/cards.ts')
  const m = 'Cache speed\n- L1: 1 ns\n- L2: 4 ns\n- RAM: 100 ns'
  const ok = checkDiagram({ found: true, type: 'chart', title: 'Latency (ns)', items: [
    { label: 'L1', quote: 'L1: 1 ns', value: 1 }, { label: 'L2', quote: 'L2: 4 ns', value: 4 }, { label: 'Disk', quote: 'Disk: 9000 ns', value: 9000 }] }, m) as { found: boolean; diagram?: { bars: unknown[] } }
  assert.equal(ok.found, true)
  assert.equal(ok.diagram?.bars.length, 2)
  assert.equal(checkDiagram({ found: true, type: 'flow', title: 'x', items: [{ label: 'Made up', quote: 'not on the slide' }, { label: 'L1', quote: 'L1: 1 ns' }] }, m).found, false)
  assert.equal(checkDiagram({ found: true, type: 'pie', title: 'x', items: [] }, m).found, false)
})
