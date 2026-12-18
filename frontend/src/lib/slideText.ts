// A slide's text in the shapes Lecture mode needs: one block of material for the explainer, the sentences a
// highlighted term is looked up in, and a summary worked out on the device when the explainer can't be asked.
// Kept free of the DOM so it can be tested with node.
import type { SlideText } from './extract'
import { isFiller } from './lineModel.ts'

/** One table row as a sentence, using the header row: "LRU: Idea – evict the least recently used page; Weakness – costly". */
export function rowText(header: string[], row: string[]): string {
  const cells = row.map((c) => c.trim())
  if (!cells.some(Boolean)) return ''
  const named = header.length === cells.length && header.length >= 2 && header.slice(1).every((h) => h.trim())
  if (!named) return cells.filter(Boolean).join(' · ')
  const rest = cells.slice(1).map((c, i) => (c ? `${header[i + 1].trim()} – ${c}` : '')).filter(Boolean)
  return cells[0] ? `${cells[0]}: ${rest.join('; ')}` : rest.join('; ')
}

/** Every table row of a slide as a sentence. */
export const tableRows = (s: Pick<SlideText, 'tables'>) =>
  (s.tables ?? []).flatMap((t) => (t.length > 1 ? t.slice(1) : t).map((r) => rowText(t.length > 1 ? t[0] : [], r))).filter(Boolean)

/** The slide as plain text for the explainer: title, points (indented as on the slide), table rows and the speaker notes. */
export function slideMaterial(s: SlideText): string {
  const points = s.bullets.map((b, i) => `${'  '.repeat(s.depth?.[i] ?? 0)}- ${b}`)
  const rows = tableRows(s).map((r) => `- ${r}`)
  return [s.title, ...points, ...rows, ...(s.notes ? [`Lecturer's notes: ${s.notes.replace(/\n+/g, ' ')}`] : [])].join('\n')
}

export const sentencesOf = (t: string) => t.match(/[^.!?]+(?:[.!?]+(?=\s|$)|$)/g)?.map((x) => x.trim()).filter(Boolean) ?? []

export type Where = 'slide' | 'table' | 'notes'
/** The sentences on a slide, each with where it came from. */
export function slideSentences(s: SlideText): { text: string; where: Where }[] {
  return [
    ...[s.title, ...s.bullets].flatMap((b) => sentencesOf(b).map((text) => ({ text, where: 'slide' as const }))),
    ...tableRows(s).map((text) => ({ text, where: 'table' as const })),
    ...sentencesOf(s.notes ?? '').map((text) => ({ text, where: 'notes' as const })),
  ]
}

const esc = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const DEFINES = /\b(is|are|means|refers to|describes|is called|is when|happens when|lets|allows)\b/

/** How well a sentence explains a term: it starts with the term and defines it, it says "Term: ..." or "Term – ...", or it just uses it. */
export function definitionScore(term: string, sentence: string): number {
  const t = esc(term.toLowerCase()), l = sentence.toLowerCase()
  if (!l.includes(term.toLowerCase())) return 0
  let v = 1
  if (new RegExp(`^(an? |the )?${t}\\b[^.]{0,30}${DEFINES.source}`).test(l)) v += 5
  else if (new RegExp(`^(an? |the )?${t}\\s*(\\([^)]*\\)\\s*)?[:–—-]\\s+\\S`).test(l)) v += 4
  else if (new RegExp(`${DEFINES.source}[^.]{0,12}\\b(called|known as)\\s+(an? |the )?${t}\\b`).test(l)) v += 4
  else if (DEFINES.test(l)) v += 1
  return v + Math.min(1, sentence.length / 160)
}

/** A term that names a table row or column, read back with its header: "LRU — Idea: evict …; Weakness: …". */
export function fromTable(term: string, s: Pick<SlideText, 'tables'>): string | null {
  const t = term.trim().toLowerCase()
  for (const tb of s.tables ?? []) {
    if (tb.length < 2) continue
    const row = tb.slice(1).find((r) => r[0]?.trim().toLowerCase() === t)
    if (row) return rowText(tb[0], row)
    const col = tb[0].findIndex((h) => h.trim().toLowerCase() === t)
    if (col > 0) return `${tb[0][col].trim()}: ${tb.slice(1).map((r) => `${r[0]} – ${r[col]}`).filter((x) => !x.endsWith('– ')).join('; ')}`
  }
  return null
}

const list = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}` : xs.join(''))

export interface SlideSummary { summary: string; points: { point: string; quote?: string }[]; source: 'device' | 'server' }

/**
 * What a slide says, worked out on the device: its main points (with their sub-points folded in), the table
 * rows, and the sentence that best explains the slide's title. Used when the explainer can't be asked.
 */
export function summarizeSlide(s: SlideText): SlideSummary {
  const points: { point: string; quote?: string }[] = []
  s.bullets.forEach((b, i) => {
    const d = s.depth?.[i] ?? 0
    const last = points[points.length - 1]
    if (d > 0 && last) last.point = `${last.point.replace(/[.]$/, '')}${last.point.includes(' — ') ? ';' : ' —'} ${b.replace(/[.]$/, '')}`
    else points.push({ point: b })
  })
  tableRows(s).forEach((r) => points.push({ point: r }))
  if (!points.length && s.notes) sentencesOf(s.notes).slice(0, 4).forEach((x) => points.push({ point: x }))
  const all = slideSentences(s).filter((x) => x.text !== s.title)
  const words = s.title.toLowerCase().split(/\W+/).filter((w) => w.length > 3)
  const key = all
    .map((x) => ({ ...x, v: definitionScore(s.title, x.text) * 2 + words.filter((w) => x.text.toLowerCase().includes(w)).length + (DEFINES.test(x.text.toLowerCase()) ? 1 : 0) }))
    .sort((a, b) => b.v - a.v)[0]
  // "Page replacement policies" reads as "about page replacement policies", but "TCP basics" keeps its capitals.
  const topic = s.title.replace(/[.:]$/, '').replace(/^([A-Z])(?=[a-z]+\b)/, (c) => c.toLowerCase())
  const parts = [`This slide is about ${topic}.`]
  if (key && key.v > 1) parts.push(key.text.replace(/([^.!?])$/, '$1.'))
  if (s.tables?.length) {
    const tb = s.tables[0]
    if (tb.length > 2 && tb[0].length >= 2) parts.push(`The table compares ${list(tb.slice(1).map((r) => r[0]).filter(Boolean))} by ${list(tb[0].slice(1)).toLowerCase()}.`)
  }
  if (s.notes && key?.where !== 'notes') parts.push(`Your lecturer adds: ${sentencesOf(s.notes)[0]}`)
  return { summary: parts.join(' '), points: points.slice(0, 6), source: 'device' }
}

// ---------- diagrams ----------

export interface Step { label: string; detail?: string }
export type Diagram = { title: string; source: 'device' | 'server' } & (
  | { type: 'flow' | 'cycle'; steps: Step[] }
  | { type: 'mindmap'; branches: (Step & { children?: string[] })[] }
  | { type: 'compare'; columns: string[]; rows: { label: string; cells: string[] }[] }
  | { type: 'chart'; unit?: string; bars: { label: string; value: number }[] })

/** A short label for a point: the part before a colon or dash, the subject before "is", or its first few words. */
export function shortLabel(t: string, max = 9): string {
  const s = t.replace(/^\d+[.)]\s*/, '').replace(/[.]$/, '').trim()
  // "LRU: evict …" or "Thrashing is when …" (but not "Addresses are translated …", which is a whole statement).
  const head = s.match(/^([^:–—]{2,48})\s*[:–—]\s+\S/)?.[1]
    ?? s.match(/^(?:an? |the )?((?:\S+\s+){0,3}?\S+)\s+(?:(?:is|are)\s+(?=when\b|an?\b|the\b|called\b|defined\b)|means\b|refers to\b)/i)?.[1]
  if (head) return head
  const words = s.split(/\s+/)
  return words.length > max ? `${words.slice(0, max - 2).join(' ')}…` : s
}
/** What is left of a point once its label is taken off. */
const rest = (t: string, label: string) => {
  if (label.endsWith('…')) return t // the label is cut short, so the whole point is the detail
  const i = t.toLowerCase().indexOf(label.toLowerCase())
  return i < 0 ? '' : t.slice(i + label.length).replace(/^\s*[:–—-]?\s*((is|are|means|refers to)\s+)?/i, '').replace(/[.]$/, '').trim()
}

const NUM = /^[-+]?[£$€]?\s*\d[\d,]*(\.\d+)?\s*(%|ms|s|kb|mb|gb|x)?$/i
const toNum = (c: string) => Number(c.replace(/[^\d.+-]/g, ''))
const STEPS = /^(\d+[.)]\s*|(step \d+|first|firstly|then|next|after that|afterwards|finally|lastly|second|third)\b)/i

/**
 * A diagram of a slide worked out from its structure: a bar chart for a table with numbers, a comparison for
 * other tables, a flow (or cycle) for ordered steps, and a mind map of points and sub-points otherwise.
 * Null when the slide has too little to draw.
 */
export function diagramFromSlide(s: SlideText): Diagram | null {
  const title = s.title.replace(/[.:]$/, '')
  const tb = s.tables?.find((t) => t.length >= 3 && t[0].length >= 2)
  if (tb) {
    const [head, ...rows] = tb
    const col = head.findIndex((_, i) => i > 0 && rows.filter((r) => NUM.test((r[i] ?? '').trim())).length >= Math.max(2, rows.length * 0.7))
    if (col > 0) {
      const unit = rows.map((r) => (r[col] ?? '').match(/(%|ms|s|kb|mb|gb)\s*$/i)?.[1]).find(Boolean)
      return { type: 'chart', title: `${head[col]} by ${head[0].toLowerCase()}`, unit, source: 'device',
        bars: rows.filter((r) => NUM.test((r[col] ?? '').trim())).map((r) => ({ label: r[0], value: toNum(r[col]) })) }
    }
    return { type: 'compare', title, columns: head.slice(1), rows: rows.map((r) => ({ label: r[0], cells: head.slice(1).map((_, i) => r[i + 1] ?? '') })), source: 'device' }
  }
  const top = s.bullets.map((b, i) => ({ b, i })).filter(({ i }) => !(s.depth?.[i]))
  const ordered = top.length >= 3 && (top.filter(({ b }) => STEPS.test(b)).length >= Math.ceil(top.length * 0.6)
    || /\b(steps?|process|stages?|phases?|cycle|lifecycle|algorithm|procedure|handshake|pipeline|how .+ works)\b/i.test(s.title))
  if (ordered) {
    const steps = top.map(({ b }) => {
      const t = b.replace(STEPS, '').replace(/^[,:\s]+/, '').replace(/^\w/, (c) => c.toUpperCase())
      const label = shortLabel(t, 14)
      return { label, detail: rest(t, label) || undefined }
    })
    const loops = /\b(cycle|loop|repeat|again|back to)\b/i.test(`${s.title} ${s.bullets[s.bullets.length - 1]}`)
    return { type: loops ? 'cycle' : 'flow', title, steps, source: 'device' }
  }
  // A line like "A → B → C" is a flow in itself.
  const arrow = s.bullets.find((b) => (b.match(/→|->/g) ?? []).length >= 2)
  if (arrow) return { type: 'flow', title, steps: arrow.split(/\s*(?:→|->)\s*/).filter(Boolean).map((x) => ({ label: shortLabel(x) })), source: 'device' }
  if (top.length < 2) return null
  const branches = top.slice(0, 6).map(({ b, i }) => {
    const children: string[] = []
    for (let k = i + 1; k < s.bullets.length && (s.depth?.[k] ?? 0) > 0; k++) children.push(shortLabel(s.bullets[k], 14))
    const label = shortLabel(b)
    return { label, detail: rest(b, label) || undefined, ...(children.length ? { children } : {}) }
  })
  return { type: 'mindmap', title, branches, source: 'device' }
}

// ---------- tidying a deck ----------

/** Lines that are never part of what a slide teaches: page numbers, dates, copyright, empty-placeholder text. */
const JUNK = [
  /^(slide|page|p\.?)?\s*#?\d+(\s*(of|\/)\s*\d+)?$/i,
  /^\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}$/,
  /^(\d{1,2}\s+)?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?(\s+\d{1,2})?,?\s+\d{4}$/i,
  /(©|\(c\)\s*\d{4}|copyright|all rights reserved)/i,
  /^click to (add|edit)\b/i,
  /^(insert|add) (your )?(text|title|notes?) here$/i,
  /^[\W_]+$/,
]
export const isJunkLine = (t: string) => { const x = t.trim(); return !x || JUNK.some((re) => re.test(x)) }
/** A line that is only code punctuation, like a closing brace, "});" or the end of a block comment, which belongs to the code on the slide. */
const CODE_MARK = /^(?=[^{}()[\]]*[{}()[\]])[{}()[\];,\s]+$|^(\/\*+|\*+\/)$/
export const isCodeMark = (t: string) => CODE_MARK.test(t.trim())
/**
 * A line of code or pseudocode: an assignment ("s := 0;", "c = 0"), a call ("input(X,Y)"), a statement that
 * opens with a keyword ("if (x > 0)", "int x;", "while (Y>0) do"), a snake_case name ("end_if") or a numbered
 * pseudocode step ("8. then reset counter"). The line filter can't tell these from filler, so they skip it.
 */
const CODE_LINE = [
  /:=|\+\+|\+=|-=|\*=|\/=|==|!=/,
  /^[A-Za-z_]\w*\([^()]*\)\s*;?$/,
  /^(if|elif|while|for|foreach|switch|return|print|printf|println|scanf|input|output)\s*\(/i,
  /^(int|float|double|char|bool|boolean|string|var|let|const|void)\s+[A-Za-z_]\w*\s*[;=,(]/i,
  /^(if|while|for)\b.*\b(then|do)$/i,
  /(^|\s)[a-z]+_[a-z_]+\b/,
  /^\d{1,3}\.\s+[a-z]/,
  /^[A-Za-z_]\w{0,10}\s*=\s*[\w"“'(-]/,
]
export const isCodeLine = (t: string) => { const x = t.trim(); return CODE_LINE.some((re) => re.test(x)) }

const key = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

/**
 * Takes out what isn't the lesson: page numbers, dates, copyright lines, and running headers and footers
 * (a course code, the lecturer's name, the university) that repeat on most slides. Speaker notes lose the
 * same, plus notes that only repeat the slide. Works on notes that were read before this existed too.
 */
const LINK = /\b(?:https?:\/\/|www\.)[^\s)>\]]+/gi
const SOURCE_LEFTOVER = /^(source|sources|link|links|url|available (at|from)|retrieved (from|on)|see|accessed|online)\W*$/i
/** A line without its web links. Empty when the line was only a link, or a "Source:" with a link. */
export function withoutLinks(t: string): string {
  if (!LINK.test(t)) return t
  LINK.lastIndex = 0
  const left = t.replace(LINK, '').replace(/[(<[]\s*[)>\]]/g, '').replace(/\s{2,}/g, ' ').replace(/[\s:;,–-]+$/, '').trim()
  return SOURCE_LEFTOVER.test(left) || !/[A-Za-z]{2}/.test(left) ? '' : left
}

/**
 * A memory-aid line: a label followed by a short question that only rephrases it ("Operation Can I use it?").
 * Returns the label, or null for any other line.
 */
export function memoryAid(t: string): string | null {
  const m = t.trim().match(/^([A-Z][\w-]*(?: [A-Z][\w-]*){0,2})\s*[:–-]?\s+((?:can|is|does|do|will|how|what|who|why|where|when|should|could|would)\b[^.?!]{0,40}\?)$/i)
  return m && /^[A-Z]/.test(m[2]) ? m[1] : null
}

/** Points with their links taken out, and runs of memory-aid lines folded into one point naming their labels. */
function plainPoints(items: { b: string; d: number }[]): { b: string; d: number }[] {
  const out: { b: string; d: number }[] = []
  for (let i = 0; i < items.length; i++) {
    const b = withoutLinks(items[i].b)
    if (!b) continue
    const label = memoryAid(b)
    if (label) {
      const run = [label]
      while (i + 1 < items.length && memoryAid(items[i + 1].b)) run.push(memoryAid(items[++i].b)!)
      out.push({ b: run.length > 1 ? `${run.slice(0, -1).join(', ')} and ${run[run.length - 1]}` : run[0], d: items[i].d })
      continue
    }
    out.push({ b, d: items[i].d })
  }
  return out
}

export function tidySlides<T extends SlideText>(slides: T[]): T[] {
  const n = slides.length
  const seen = new Map<string, number>()
  const seenNotes = new Map<string, number>()
  const count = (m: Map<string, number>, lines: string[]) => new Set(lines.map(key).filter((k) => k.length > 2)).forEach((k) => m.set(k, (m.get(k) ?? 0) + 1))
  slides.forEach((s) => { count(seen, s.bullets); count(seenNotes, (s.notes ?? '').split('\n')) })
  // A line on at least a third of the slides (and three of them) is a header or footer, not a point.
  const often = (m: Map<string, number>, t: string) => n >= 4 && (m.get(key(t)) ?? 0) >= Math.max(3, n * 0.34)
  // Titles numbered by the file ("07 Software quality", "14 Quality factors") lose the number when most of them have one.
  const numbered = slides.filter((s) => /^\d{1,3}\s+[A-Za-z]/.test(s.title)).length >= Math.max(2, n * 0.5)
  if (numbered) slides = slides.map((s) => ({ ...s, title: s.title.replace(/^\d{1,3}\s+(?=[A-Za-z])/, '') }))
  const titles = new Map<string, number>()
  slides.forEach((s) => titles.set(key(s.title), (titles.get(key(s.title)) ?? 0) + 1))

  return slides.map((s) => {
    const keep = s.bullets.map((b, i) => ({ b, d: s.depth?.[i] ?? 0 }))
      .filter(({ b }) => isCodeMark(b) || (!isJunkLine(b) && (isCodeLine(b) || !isFiller(b)) && !often(seen, b) && key(b) !== key(s.title)))
    let title = s.title
    let bullets = plainPoints(keep)
    // A course name or deck name used as the title on most pages: the first real point is the title instead.
    if ((isJunkLine(title) || (n >= 4 && (titles.get(key(title)) ?? 0) >= n * 0.5)) && bullets.length > 1 && bullets[0].b.length < 90) {
      title = bullets[0].b
      bullets = bullets.slice(1)
    }
    const slideText = new Set([s.title, ...s.bullets].map(key))
    const notes = (s.notes ?? '').split('\n').map((x) => withoutLinks(x.trim()))
      .filter((x) => isCodeMark(x) || (!isJunkLine(x) && (isCodeLine(x) || !isFiller(x)) && !often(seenNotes, x) && !slideText.has(key(x))))
      .join('\n')
    const depth = bullets.map((x) => x.d)
    const out: T = { ...s, title, bullets: bullets.map((x) => x.b) }
    if (depth.some(Boolean)) out.depth = depth; else delete out.depth
    if (notes.replace(/\W/g, '').length > 2) out.notes = notes; else delete out.notes
    return out
  })
}

// ---------- the cover: title pages, author details and reading instructions ----------

/** A page about the notes rather than the subject: who wrote them, how to read them, licences, contents. */
const ABOUT_TITLE = /^(how to (read|use)\b.*|reading guide|using (this|these) .*|before you (begin|start)|about (this|these|the) (document|notes|slides|module|course|guide|lecture)s?|instructions( for .*)?|reading instructions|acknowledg.*|credits|copyright( notice)?|licen[cs]e|disclaimer|preface|foreword|(table of )?contents|authors?|about the authors?|contact( details| information| us)?|(course|module|subject) (info|information|details|outline)|housekeeping|admin.*)$/
const ABOUT_LINE = /\b(author|prepared by|written by|compiled by|created by|edited by|lecturer|instructor|tutor|coordinator|e-?mail|contact|office( hours)?|room\s*\d|phone|tel\.?|version\s*\d|last (updated|revised|modified)|copyright|©|all rights reserved|licen[cs]ed?|creative commons|how to (read|use)|read (this|these|each)|you should|before (each|the) (lecture|class)|faculty of|school of|department of|university|college|semester|trimester|academic year|session 20\d\d)\b|@[\w-]+\.\w|^(dr|prof|professor|mr|ms|mrs|assoc\.? prof)\.?\s+[A-Z]/i
const TITLE_BITS = /\b([A-Z]{2,5}\s?\d{3,5}[A-Z]?|lecture\s*\d+|week\s*\d+|chapter\s*\d+|topic\s*\d+|unit\s*\d+|(19|20)\d{2})\b/i

export interface CoverPart { title: string; lines: string[] }

const words = (t: string) => t.split(/\s+/).filter(Boolean).length

/**
 * Splits off the pages at the start of a deck that are about the notes rather than the subject: the title
 * page, author and contact details, how-to-read instructions, licences and contents. They go on the cover,
 * so the first slide a student reads is the first one that teaches something. Only the first few pages are
 * looked at, and it stops at the first page that teaches.
 */
export function splitCover<T extends SlideText>(slides: T[], deckTitle: string): { about: CoverPart[]; slides: T[] } {
  const about: CoverPart[] = []
  const deckKey = key(deckTitle)
  let i = 0
  for (; i < Math.min(5, slides.length - 1); i++) {
    const s = slides[i]
    const lines = [...s.bullets, ...(s.notes ? s.notes.split('\n') : [])].filter(Boolean)
    const admin = lines.filter((l) => ABOUT_LINE.test(l)).length
    const short = s.bullets.length <= 5 && words(s.bullets.join(' ')) <= 40 && !s.tables?.length
    const titlePage = i === 0 && short && (
      (deckKey.length >= 6 && key(s.title).length >= 6 && (key(s.title).includes(deckKey) || deckKey.includes(key(s.title)))) ||
      TITLE_BITS.test(s.title) || admin > 0 || s.bullets.some((b) => TITLE_BITS.test(b)))
    const aboutPage = ABOUT_TITLE.test(key(s.title)) || (lines.length > 0 && admin / lines.length >= 0.5)
    if (!titlePage && !aboutPage) break
    about.push({ title: s.title, lines: lines.map((l) => l.trim()) })
  }
  return { about, slides: slides.slice(i) }
}

// ---------- points as notes ----------

export type NoteBlock = { kind: 'p'; text: string } | { kind: 'formula'; text: string }

const isFormula = (t: string) => (/[=≈≤≥]|->|→/.test(t) && t.split(/\s+/).length <= 14 && !/[.!?]$/.test(t)) || /^(SELECT|INSERT|UPDATE|DELETE|CREATE)\b/.test(t)
/** A line of code, shown as it is: a brace on its own, or a line that opens or closes a block or ends a call. */
const isCode = (t: string) => isCodeMark(t) || isCodeLine(t) || /(?:[{}]|[)\]]\s*;|\+\+\s*;)\s*$/.test(t.trim())
/** Shown as written in the notes, never turned into a sentence. */
const asIs = (t: string) => isFormula(t) || isCode(t)
const VERB = /\b(is|are|was|were|be|been|has|have|had|do|does|did|can|could|will|would|should|may|must|gives?|makes?|uses?|means?|shows?|helps?|leads?|takes?|holds?|keeps?|finds?|moves?|runs?|sets?|stops?|lets?|needs?|happens?|occurs?|causes?|produces?|converts?|records?|measures?|describes?|checks?|removes?|adds?|splits?|evicts?|maps?|lowers?|raises?|increases?|decreases?|reduces?|changes?|controls?|defines?|refers?|contains?|includes?|requires?|allows?|prevents?|stores?|sends?|receives?)\b/i
/** A short label rather than a sentence: "Mutual exclusion", "Correctness". */
const isLabel = (t: string) => t.split(/\s+/).length <= 4 && !/[.!?:;]/.test(t) && !isFormula(t) && !VERB.test(t.split(/\s+/).slice(1).join(' '))
/** A point as a sentence: a full stop is added, and a trailing comma or semicolon becomes one. A lead-in ending in a colon is left as it is. */
const sentence = (t: string) => { const x = t.trim().replace(/\s+/g, ' ').replace(/\s*[,;]$/, ''); return /[.!?:]$/.test(x) ? x : `${x}.` }
const lowerFirst = (t: string) => (/^[A-Z][a-z]/.test(t) && !/^[A-Z][a-z]*[A-Z]/.test(t) ? t[0].toLowerCase() + t.slice(1) : t)
const listOf = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`)

/** One point as a sentence: "Reliability: works every time" reads "Reliability means it works every time." */
const NOTE_WORD = /^(note|notes|nb|result|results|tip|hint|warning|important|remember|example|e\.g\.|output|input|answer|solution|step \d+)$/i
const DETERMINER = /^(the|a|an|this|that|these|those|its|their|his|her|our|your|each|every|any|all|no|some|how|when|what|whether)\s/i
function asSentence(t: string): string {
  const m = t.match(/^([^:]{2,40}):\s+(.+)$/)
  if (m && !isFormula(t)) {
    const [, term, rest] = m
    // A note or result label ("NOTE: run it first") stays as it is.
    if (NOTE_WORD.test(term)) return `${term}: ${sentence(rest)}`
    const parts = rest.split(/,\s*/)
    if (parts.length >= 3 && parts.every((p) => p.split(/\s+/).length <= 4)) return `${term} covers ${listOf(parts.map((p) => p.replace(/\.$/, '')))}.`
    // "LRU: evicts the oldest page" reads "LRU evicts the oldest page"; "Reliability: the software works" reads "Reliability means the software works".
    if (VERB.test(rest.split(/\s+/)[0])) return `${term} ${sentence(lowerFirst(rest))}`
    // "means" only reads right before a noun phrase ("Motivation: errors often occur" stays as it is).
    if (DETERMINER.test(rest)) return `${term} means ${sentence(lowerFirst(rest))}`
    return `${term}: ${sentence(rest)}`
  }
  return sentence(t)
}

/**
 * The slide's points written out as notes: a point and the points under it become one or two sentences,
 * runs of short labels become one sentence listing them, and formulas stay on their own line. Nothing is
 * added that isn't on the slide; this is only how it reads.
 */
export function asNotes(s: Pick<SlideText, 'bullets' | 'depth'>): NoteBlock[] {
  const items = s.bullets.map((b, i) => ({ t: b.trim(), d: s.depth?.[i] ?? 0 })).filter((x) => x.t)
  const top = items.length ? Math.min(...items.map((x) => x.d)) : 0
  const groups: { head: string; kids: string[] }[] = []
  for (const it of items) {
    if (it.d <= top || !groups.length) groups.push({ head: it.t, kids: [] })
    else groups[groups.length - 1].kids.push(it.t)
  }
  const blocks: NoteBlock[] = []
  let para: string[] = []
  const flush = () => { if (para.length) blocks.push({ kind: 'p', text: para.join(' ') }); para = [] }
  const say = (x: string) => { para.push(x); if (para.length >= 4) flush() }
  let labels: string[] = []
  const flushLabels = () => {
    if (labels.length === 1) say(`Another key idea is ${labels[0]}.`)
    else if (labels.length > 1) say(`The key ideas here are ${listOf(labels.map((l, i) => (i ? lowerFirst(l) : l)))}.`)
    labels = []
  }
  for (const g of groups) {
    if (asIs(g.head)) {
      flushLabels(); flush(); blocks.push({ kind: 'formula', text: g.head })
      g.kids.forEach((k) => (asIs(k) ? blocks.push({ kind: 'formula', text: k }) : say(asSentence(k))))
      continue
    }
    if (isLabel(g.head) && !g.kids.length) { labels.push(g.head); continue }
    flushLabels()
    const kidLabels = g.kids.length > 0 && g.kids.every(isLabel)
    if (kidLabels) {
      const head = g.head.replace(/[:.]$/, '')
      const kids = listOf(g.kids.map(lowerFirst))
      say(isLabel(head) ? `${head} ${/s$/.test(head) ? 'include' : 'includes'} ${kids}.` : `${sentence(head)} This covers ${kids}.`)
    } else {
      say(asSentence(g.head))
      g.kids.forEach((k) => (asIs(k) ? (flush(), blocks.push({ kind: 'formula', text: k })) : say(asSentence(k))))
    }
  }
  flushLabels()
  flush()
  return blocks
}
