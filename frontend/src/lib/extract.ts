// Reading a student's own files in the browser, so notes and slides work before the backend exists.
// PDF text comes from pdf.js, Word and PowerPoint files are unzipped and their XML read directly,
// pictures go through Tesseract OCR, and plain text is split on its headings. Every reader returns
// the same shape: blocks of text (some marked as headings) and, for slide-like files, one slide per page.
import { shrinkImage } from './image'

export interface Block { text: string; heading?: boolean }
export interface SlideText { title: string; bullets: string[]; image?: string }
export interface Extracted { blocks: Block[]; slides: SlideText[]; image?: string }

export type FileKind = 'pdf' | 'docx' | 'pptx' | 'image' | 'text'

export const ACCEPT = '.pdf,.docx,.pptx,.txt,.md,.markdown,.csv,.rtf,.png,.jpg,.jpeg,.webp,.gif,.bmp,application/pdf,image/*,text/plain'
export const MAX_BYTES = 40 * 1024 * 1024

/** What kind of file this is, from its MIME type or name. Null for files DearIvy can't read. */
export function kindOf(name: string, mime = ''): FileKind | null {
  const ext = name.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] ?? ''
  if (mime === 'application/pdf' || ext === 'pdf') return 'pdf'
  if (mime.includes('wordprocessingml') || ext === 'docx') return 'docx'
  if (mime.includes('presentationml') || ext === 'pptx') return 'pptx'
  if (mime.startsWith('image/') || ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'].includes(ext)) return 'image'
  if (mime.startsWith('text/') || ['txt', 'md', 'markdown', 'csv', 'rtf'].includes(ext)) return 'text'
  return null
}

export const kindName: Record<FileKind, string> = { pdf: 'PDF', docx: 'Word document', pptx: 'PowerPoint', image: 'Picture', text: 'Text' }

const clean = (s: string) => s.replace(/ /g, ' ').replace(/[ \t]+/g, ' ').trim()

/** Reads any supported file. `onStep` reports progress such as "Page 3 of 12". */
export async function extract(file: Blob, kind: FileKind, onStep?: (s: string) => void): Promise<Extracted> {
  if (kind === 'pdf') return readPdf(await file.arrayBuffer(), onStep)
  if (kind === 'docx') return readDocx(new Uint8Array(await file.arrayBuffer()))
  if (kind === 'pptx') return readPptx(new Uint8Array(await file.arrayBuffer()))
  if (kind === 'image') return readImage(file, onStep)
  return readText(await file.text())
}

// ---------- PDF ----------

async function readPdf(data: ArrayBuffer, onStep?: (s: string) => void): Promise<Extracted> {
  const pdfjs = await import('pdfjs-dist')
  const { default: workerSrc } = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
  pdfjs.GlobalWorkerOptions.workerSrc = workerSrc
  const task = pdfjs.getDocument({ data: new Uint8Array(data) })
  let doc
  try { doc = await task.promise } catch (e) {
    throw new Error((e as Error).name === 'PasswordException' ? 'This PDF is password protected. Save a copy without a password and try again.' : 'This PDF could not be opened.')
  }
  const pages: string[][] = []
  for (let n = 1; n <= doc.numPages; n++) {
    onStep?.(`Reading page ${n} of ${doc.numPages}`)
    const page = await doc.getPage(n)
    const content = await page.getTextContent()
    const lines: string[] = []
    let line = ''
    for (const it of content.items) {
      if (!('str' in it)) continue
      line += it.str
      if (it.hasEOL) { if (clean(line)) lines.push(clean(line)); line = '' }
    }
    if (clean(line)) lines.push(clean(line))
    pages.push(lines)
    page.cleanup()
  }
  await task.destroy()
  const words = pages.flat().join(' ').split(/\s+/).filter(Boolean).length
  if (words < 5) throw new Error('This PDF has no text to read. It may be scanned pictures: upload the pages as pictures and DearIvy will read the text from them.')
  // Lecture slides saved as PDF have few words on each page; those become slides as well as notes.
  const slideLike = pages.length > 1 && words / pages.length < 140
  const blocks: Block[] = []
  const slides: SlideText[] = []
  pages.forEach((lines, i) => {
    if (!lines.length) return
    if (slideLike) {
      const [title, ...rest] = lines
      const bullets = joinLines(rest)
      slides.push({ title: title.length < 90 ? title : `Page ${i + 1}`, bullets: title.length < 90 ? bullets : joinLines(lines) })
      blocks.push({ text: title, heading: title.length < 90 })
      bullets.forEach((b) => blocks.push({ text: b }))
    } else {
      linesToBlocks(lines).forEach((b) => blocks.push(b))
    }
  })
  return { blocks, slides }
}

/** Lines of a page become paragraphs: a line ends its paragraph when it ends a sentence or is much shorter than the rest. */
function linesToBlocks(lines: string[]): Block[] {
  const lens = lines.map((l) => l.length).sort((a, b) => a - b)
  const typical = lens[Math.floor(lens.length * 0.75)] ?? 80
  const out: Block[] = []
  let para = ''
  const flush = () => { if (para) out.push({ text: para }); para = '' }
  for (const l of lines) {
    if (isHeading(l, typical)) { flush(); out.push({ text: l, heading: true }); continue }
    para = para ? (para.endsWith('-') ? para.slice(0, -1) + l : `${para} ${l}`) : l
    if (/[.!?:;]["”’)]?$/.test(l) && l.length < typical * 0.9) flush()
  }
  flush()
  return out
}

function joinLines(lines: string[]): string[] {
  const out: string[] = []
  for (const l of lines) {
    const bullet = /^[•\-–*▪●◦○■□➢►✓]\s*/.test(l) || /^\d+[.)]\s/.test(l)
    const t = l.replace(/^[•\-–*▪●◦○■□➢►✓]\s*/, '')
    if (!out.length || bullet || /[.!?:]$/.test(out[out.length - 1]) || /^[A-Z]/.test(t) && out[out.length - 1].length < 40) out.push(t)
    else out[out.length - 1] += ` ${t}`
  }
  return out.filter((x) => x.length > 1)
}

function isHeading(l: string, typical = 80): boolean {
  if (l.length > 90 || l.length < 3 || /[.,;]$/.test(l)) return false
  if (/^(\d+(\.\d+)*|[IVX]+\.|chapter|section|part|lecture|week|topic|unit)\b/i.test(l) && l.split(' ').length <= 12) return true
  const words = l.split(' ')
  return l.length < typical * 0.6 && words.length <= 8 && words.filter((w) => /^[A-Z0-9]/.test(w)).length >= Math.ceil(words.length * 0.6) && !/^[A-Z][a-z]+ [a-z]/.test(l)
}

// ---------- Word and PowerPoint (both are zipped XML) ----------

async function unzip(data: Uint8Array): Promise<Record<string, Uint8Array>> {
  const { unzipSync } = await import('fflate')
  try { return unzipSync(data) } catch { throw new Error('This file could not be opened. It may be damaged, or saved in an older format (.doc or .ppt): save it as .docx or .pptx and try again.') }
}
const xml = (b: Uint8Array | undefined) => b ? new DOMParser().parseFromString(new TextDecoder().decode(b), 'application/xml') : null
const all = (el: Document | Element, tag: string) => Array.from(el.getElementsByTagName(tag))

async function readDocx(data: Uint8Array): Promise<Extracted> {
  const files = await unzip(data)
  const doc = xml(files['word/document.xml'])
  if (!doc) throw new Error('This doesn’t look like a Word document.')
  const blocks: Block[] = []
  for (const p of all(doc, 'w:p')) {
    let text = ''
    for (const n of all(p, '*')) {
      if (n.tagName === 'w:t') text += n.textContent ?? ''
      else if (n.tagName === 'w:tab') text += ' '
      else if (n.tagName === 'w:br') text += ' '
    }
    text = clean(text)
    if (!text) continue
    const style = p.getElementsByTagName('w:pStyle')[0]?.getAttribute('w:val') ?? ''
    const outline = p.getElementsByTagName('w:outlineLvl').length > 0
    blocks.push({ text, heading: /^(heading|title|subtitle|berschrift|titre)/i.test(style) || outline || (isHeading(text) && text.length < 60 && p.getElementsByTagName('w:b').length > 0) })
  }
  if (!blocks.length) throw new Error('This Word document has no text in it.')
  return { blocks, slides: [] }
}

async function readPptx(data: Uint8Array): Promise<Extracted> {
  const files = await unzip(data)
  const pres = xml(files['ppt/presentation.xml'])
  const rels = xml(files['ppt/_rels/presentation.xml.rels'])
  if (!pres || !rels) throw new Error('This doesn’t look like a PowerPoint file.')
  const target = new Map(all(rels, 'Relationship').map((r) => [r.getAttribute('Id'), r.getAttribute('Target') ?? '']))
  const order = all(pres, 'p:sldId').map((s) => target.get(s.getAttribute('r:id')) ?? '').filter(Boolean)
    .map((t) => `ppt/${t.replace(/^\/?ppt\//, '').replace(/^\.\.\//, '')}`)
  const slides: SlideText[] = []
  const blocks: Block[] = []
  order.forEach((path, i) => {
    const s = xml(files[path])
    if (!s) return
    let title = ''
    const bullets: string[] = []
    for (const sp of [...all(s, 'p:sp'), ...all(s, 'p:graphicFrame')]) {
      const ph = sp.getElementsByTagName('p:ph')[0]?.getAttribute('type') ?? ''
      const paras = all(sp, 'a:p').map((p) => clean(all(p, 'a:t').map((t) => t.textContent ?? '').join(''))).filter(Boolean)
      if (!paras.length || ph === 'sldNum' || ph === 'dt' || ph === 'ftr') continue
      if (!title && (ph === 'title' || ph === 'ctrTitle')) title = paras.join(' ')
      else bullets.push(...paras)
    }
    if (!title && !bullets.length) return
    const t = title || (bullets[0]?.length < 80 ? bullets.shift()! : `Slide ${i + 1}`)
    slides.push({ title: t, bullets })
    blocks.push({ text: t, heading: true })
    bullets.forEach((b) => blocks.push({ text: b }))
  })
  if (!slides.length) throw new Error('This PowerPoint has no text on its slides.')
  return { blocks, slides }
}

// ---------- pictures ----------

async function readImage(file: Blob, onStep?: (s: string) => void): Promise<Extracted> {
  const image = await shrinkImage(file as File, 1600, 0.82)
  onStep?.('Reading the text in your picture')
  const [{ createWorker }, { default: workerPath }, { default: corePath }] = await Promise.all([
    import('tesseract.js'), import('tesseract.js/dist/worker.min.js?url'), import('tesseract.js-core/tesseract-core-simd-lstm.wasm.js?url'),
  ])
  // Everything OCR needs ships with DearIvy (no CDN), so pictures can be read offline too.
  const langPath = new URL('./tessdata', location.href.replace(/[?#].*$/, '').replace(/[^/]*$/, '')).href
  const worker = await createWorker('eng', 1, {
    workerPath, corePath, langPath, gzip: true,
    logger: (m: { status: string; progress: number }) => { if (m.status === 'recognizing text') onStep?.(`Reading the text · ${Math.round(m.progress * 100)}%`) },
  })
  try {
    const { data } = await worker.recognize(image)
    const lines = data.text.split('\n').map(clean).filter((l) => l.length > 1 && /[a-z0-9]{2}/i.test(l))
    if (!lines.length) throw new Error('No text could be found in this picture. Try a sharper, well-lit photo.')
    const blocks = linesToBlocks(lines)
    const [first, ...rest] = lines
    return { blocks, slides: [{ title: first.length < 80 ? first : 'Your picture', bullets: joinLines(first.length < 80 ? rest : lines), image }], image }
  } finally { await worker.terminate() }
}

// ---------- plain text and Markdown ----------

function readText(raw: string): Extracted {
  const text = raw.replace(/\r\n?/g, '\n')
  if (/^\s*\{\\rtf/.test(text)) return readText(text.replace(/\\par[d]?/g, '\n').replace(/\{\\[^{}]*\}|\\[a-z]+-?\d* ?|[{}]/g, ''))
  const blocks: Block[] = []
  for (const chunk of text.split(/\n\s*\n/)) {
    const lines = chunk.split('\n').map((l) => l.trim()).filter(Boolean)
    if (!lines.length) continue
    let para: string[] = []
    const flush = () => { if (para.length) blocks.push({ text: clean(para.join(' ')) }); para = [] }
    for (const l of lines) {
      const md = l.match(/^#{1,6}\s+(.*)$/)
      if (md) { flush(); blocks.push({ text: clean(md[1]), heading: true }); continue }
      if (/^[-*+•]\s+|^\d+[.)]\s+/.test(l)) { flush(); blocks.push({ text: clean(l.replace(/^[-*+•]\s+|^\d+[.)]\s+/, '')) }); continue }
      para.push(l.replace(/\*\*|__|`/g, ''))
    }
    if (para.length === 1 && lines.length === 1 && isHeading(para[0])) { blocks.push({ text: clean(para[0]), heading: true }); para = [] }
    flush()
  }
  if (!blocks.length) throw new Error('This file is empty.')
  return { blocks, slides: [] }
}
