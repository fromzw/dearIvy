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

test('diagrams from Ivy are cleaned before they are drawn', async () => {
  const { cleanMermaid } = await import('../functions/lib/cards.ts')
  assert.equal(cleanMermaid('```mermaid\nsequenceDiagram\n  Client->>Server: SYN\n```'), 'sequenceDiagram\n  Client->>Server: SYN')
  assert.equal(cleanMermaid('%%{init: {"securityLevel":"loose"}}%%\nflowchart LR\n  A --> B\n  click A "javascript:alert(1)"'), 'flowchart LR\n  A --> B')
  assert.equal(cleanMermaid('Here is a diagram: A -> B'), null)
  assert.equal(cleanMermaid(`flowchart TD\n${'  A --> B\n'.repeat(80)}`), null)
})

test('footers, page numbers and repeated notes are taken off the slides', async () => {
  const { tidySlides } = await import('../src/lib/slideText.ts')
  const deck = [1, 2, 3, 4, 5].map((i) => ({
    title: i === 1 ? 'CS2002 Operating Systems' : `Topic ${i}`,
    bullets: [`Point about topic ${i}`, 'CS2002 Operating Systems', `${i}`, '© 2024 Pearson Education'],
    notes: `Copyright Pearson 2024\nThe lecturer adds detail ${i}\nPoint about topic ${i}`,
  }))
  const out = tidySlides(deck)
  assert.deepEqual(out[1].bullets, ['Point about topic 2'])
  assert.equal(out[1].notes, 'The lecturer adds detail 2')
  assert.equal(out[2].title, 'Topic 3')
  // A short deck keeps lines that only repeat because it is short.
  assert.deepEqual(tidySlides([{ title: 'A', bullets: ['same', 'x'] }, { title: 'B', bullets: ['same'] }])[1].bullets, ['same'])
})

test('a title that is only a page number gives way to the first point', async () => {
  const { tidySlides } = await import('../src/lib/slideText.ts')
  const [s] = tidySlides([{ title: '12', bullets: ['Deadlock conditions', 'Mutual exclusion', 'Hold and wait'], depth: [0, 1, 1] }])
  assert.equal(s.title, 'Deadlock conditions')
  assert.deepEqual(s.bullets, ['Mutual exclusion', 'Hold and wait'])
  assert.deepEqual(s.depth, [1, 1])
})

test('ivy describes a diagram and the mermaid is written for her', async () => {
  const { buildMermaid } = await import('../functions/lib/cards.ts')
  const flow = buildMermaid({
    kind: 'flow',
    nodes: [{ id: 'cpu', label: 'CPU asks for "page 2"; now', shape: 'round' }, { id: 'tlb', label: 'TLB hit?', shape: 'decision' }],
    links: [{ from: 'cpu', to: 'tlb', label: 'virtual [address]' }, { from: 'tlb', to: 'ram', label: 'yes', dashed: true }],
  })
  assert.equal(flow, 'flowchart TD\n  n0(["CPU asks for \'page 2\', now"])\n  n1{"TLB hit?"}\n  n2["ram"]\n  n0 -->|"virtual address"| n1\n  n1 -.->|"yes"| n2')
  const seq = buildMermaid({ kind: 'sequence', nodes: [{ id: 'c', label: 'Client' }, { id: 's', label: 'Server' }], links: [{ from: 'c', to: 's', label: 'SYN; seq=1' }] })
  assert.equal(seq, 'sequenceDiagram\n  participant p0 as Client\n  participant p1 as Server\n  p0->>p1: SYN, seq=1')
  assert.match(buildMermaid({ kind: 'chart', bars: [{ label: 'FIFO', value: 9 }, { label: 'LRU', value: 7.5 }] }) ?? '', /x-axis \["FIFO", "LRU"\]\n {2}bar \[9, 7.5\]/)
  assert.match(buildMermaid({ kind: 'states', nodes: [{ id: 'r', label: 'Ready' }, { id: 'run', label: 'Running' }], links: [{ from: 'r', to: 'run', label: 'dispatch' }] }) ?? '', /s0 --> s1 : dispatch/)
  assert.equal(buildMermaid({ kind: 'flow', nodes: [{ id: 'a', label: 'Only one' }] }), null)
})

test('the title page, authors and reading instructions go on the cover', async () => {
  const { splitCover } = await import('../src/lib/slideText.ts')
  const deck = [
    { title: 'CS2002 Operating Systems', bullets: ['Lecture 7: Virtual memory', 'Dr Tan Wei Ming', 'Semester 1, 2026'] },
    { title: 'How to read these notes', bullets: ['Read each section before the lecture', 'Boxes marked * are not examined'] },
    { title: 'Authors', bullets: ['Prepared by Dr Tan', 'Email: tan@uni.edu.my'] },
    { title: 'Virtual memory', bullets: ['Each process sees its own address space'] },
    { title: 'Copyright law basics', bullets: ['Who owns a work'] },
  ]
  const { about, slides } = splitCover(deck, 'Week 7 Virtual Memory')
  assert.deepEqual(about.map((a) => a.title), ['CS2002 Operating Systems', 'How to read these notes', 'Authors'])
  assert.deepEqual(slides.map((s) => s.title), ['Virtual memory', 'Copyright law basics'])
  // A deck that starts teaching on its first slide keeps it.
  const plain = splitCover([{ title: 'Instruction set architecture', bullets: ['Registers', 'Opcodes'] }, { title: 'Pipelining', bullets: ['Stages'] }, { title: 'Hazards', bullets: ['Data hazards'] }], 'ISA')
  assert.equal(plain.about.length, 0)
  assert.equal(plain.slides.length, 3)
})

test('ivy tidies a jumbled page and keeps only lines that come from it', async () => {
  const db = { prepare: () => ({ bind() { return this }, first: async () => null, run: async () => ({}) }) }
  const page = 'BMSE2103 / Chapter 9 WORKED EXAMPLE / 202609\nSQA is the planned work that gives confidence in quality across development and maintenance.\nOperation Can I use it?\nStep or input Interpretation Result\nCorrectness Does it do what the user needs Meets requirements\nExplain why reliability matters.'
  let calls = 0
  const ai: Ai = { run: async (_m, input) => {
    calls++
    // The schema-guided call fails once; the plain call answers.
    if ((input as { response_format?: unknown }).response_format) throw new Error('schema rejected')
    return { response: JSON.stringify({ found: true, title: 'Software Quality Assurance', points: [
      { text: 'SQA is the planned work that gives confidence in quality across development and maintenance.', depth: 0 },
      { text: 'SQA guarantees zero defects through formal proofs.', depth: 0 },
    ], table: { header: ['Step or input', 'Interpretation', 'Result'], rows: [['Correctness', 'Does it do what the user needs', 'Meets requirements']] },
    questions: ['Explain why reliability matters.'] }) }
  } }
  const r = await explainTerm({ AI: ai }, db as never, 'u1', { tidy: true, material: page }) as { found: boolean; bullets: string[]; tables?: string[][][]; questions?: string[] }
  assert.equal(calls, 2)
  assert.equal(r.found, true)
  assert.deepEqual(r.bullets, ['SQA is the planned work that gives confidence in quality across development and maintenance.'])
  assert.equal(r.tables?.[0].length, 2)
  assert.deepEqual(r.questions, ['Explain why reliability matters.'])
})

test('numbered file titles lose their numbers', async () => {
  const { tidySlides } = await import('../src/lib/slideText.ts')
  const out = tidySlides([{ title: '07 Software quality', bullets: ['a b c'] }, { title: '14 Quality factors', bullets: ['d e f'] }, { title: 'Summary', bullets: ['g'] }])
  assert.deepEqual(out.map((s) => s.title), ['Software quality', 'Quality factors', 'Summary'])
})

test('links and memory-aid questions are taken off the points', async () => {
  const { tidySlides, withoutLinks, memoryAid } = await import('../src/lib/slideText.ts')
  assert.equal(withoutLinks('Source: https://example.com/sqa'), '')
  assert.equal(withoutLinks('Read the ISO 25010 summary (https://iso25000.com/index.php) before class'), 'Read the ISO 25010 summary before class')
  assert.equal(withoutLinks('www.example.com'), '')
  assert.equal(memoryAid('Operation Can I use it?'), 'Operation')
  assert.equal(memoryAid('What is software quality?'), null)
  const [s] = tidySlides([{ title: 'Quality factors', bullets: ['SQA gives confidence in quality.', 'Operation Can I use it?', 'Revision Can I change it?', 'Transition Can I move it?', 'https://example.com'] }])
  // The line filter model takes memory-aid lines out altogether.
  assert.deepEqual(s.bullets, ['SQA gives confidence in quality.'])
})

test('a spent daily AI allowance gets its own message', async () => {
  const { aiFailed } = await import('../functions/lib/cards.ts')
  const q = aiFailed(new Error('AiError: 4006: you have used up your daily free allocation of 10,000 neurons'), 'x')
  assert.equal(q.code, 'ai_quota')
  assert.equal(q.status, 429)
  assert.match(aiFailed(new Error('AiError: 3040: Capacity temporarily exceeded'), 'Ivy didn’t answer.').message, /Workers AI error 3040/)
})

test('points read as notes', async () => {
  const { asNotes } = await import('../src/lib/slideText.ts')
  const blocks = asNotes({ bullets: ['Reliability: the software does what it should, every time', 'Coffman conditions', 'Mutual exclusion', 'Hold and wait', 'Defect density = defects / KLOC'], depth: [0, 0, 1, 1, 0] })
  assert.deepEqual(blocks, [
    { kind: 'p', text: 'Reliability means the software does what it should, every time. Coffman conditions include mutual exclusion and hold and wait.' },
    { kind: 'formula', text: 'Defect density = defects / KLOC' },
  ])
})

test('code on a slide keeps its braces, and the notes show it as written', async () => {
  const { tidySlides, asNotes, isCodeMark } = await import('../src/lib/slideText.ts')
  const [s] = tidySlides([{ title: 'Loops', bullets: ['while (x < y) {', 'x++;', '}', 'Printf("value of x = ", x);', '•', '12'], notes: 'if (ok) {\n}\n3' }])
  assert.deepEqual(s.bullets, ['while (x < y) {', 'x++;', '}', 'Printf("value of x = ", x);'])
  assert.equal(s.notes, 'if (ok) {\n}')
  assert.deepEqual(asNotes(s), s.bullets.map((text) => ({ kind: 'formula', text })))
  // Indented code under a line of code is kept in the notes too.
  const [t] = tidySlides([{ title: 'If', bullets: ['if (x > 0) {', 'print(x);', '}', 'The test runs once per item.'], depth: [0, 1, 0, 0] }])
  assert.deepEqual(asNotes(t).map((b) => b.text), ['if (x > 0) {', 'print(x);', '}', 'The test runs once per item.'])
  for (const t of ['}', '};', '});', '{', '*/', '/*']) assert.ok(isCodeMark(t), t)
  for (const t of ['•', '-', '---', ';', '...', '12', '}else{']) assert.ok(!isCodeMark(t), t)
})

test('pseudocode and code lines are never taken for filler', async () => {
  const { tidySlides, isCodeLine } = await import('../src/lib/slideText.ts')
  const code = ['s := 0;', 'input(X,Y)', 'end_for_do', 'c = 0', 'if (passwordEnteredOK())', 'while (Y>0) and (not EOF) do', 'Int x;', '8. then reset counter', '11. end if', '13. enddo']
  const [s] = tidySlides([{ title: 'Pseudocode', bullets: code }])
  assert.deepEqual(s.bullets, code)
  for (const t of ['Source: https://youtu.be/supply_demand', 'Terminology (4/6)', 'UI (XAML)', 'Double-click Demo.slnx (solution file).', 'Return the model (result) to view.', '3. Testing Levels', 'Example 2:', 'Thank you']) assert.ok(!isCodeLine(t), t)
})

test('notes keep lead-ins and note labels as they are written', async () => {
  const { asNotes } = await import('../src/lib/slideText.ts')
  const text = asNotes({ bullets: ['Consists of three primitives:', 'NOTE: run the app side-by-side', 'Skip loop entirely;', 'Predicate nodes: represent conditions for branching', 'if (x + y < 100)'] }).map((b) => b.text)
  assert.deepEqual(text, ['Consists of three primitives: NOTE: run the app side-by-side. Skip loop entirely. Predicate nodes: represent conditions for branching.', 'if (x + y < 100)'])
})
