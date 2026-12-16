// A slide's text in the shapes Lecture mode needs: one block of material for the explainer, the sentences a
// highlighted term is looked up in, and a summary worked out on the device when the explainer can't be asked.
// Kept free of the DOM so it can be tested with node.
import type { SlideText } from './extract'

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
