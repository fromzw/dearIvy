// Reading a student's own files in the browser, so notes and slides work before the backend exists.
// PDF text and pictures come from pdf.js, Word and PowerPoint files are unzipped and their XML and
// media read directly, photos go through Tesseract OCR, and plain text is split on its headings.
// Every reader returns the same shape: blocks in reading order (headings with a level, paragraphs,
// list items and pictures) and, for slide-like files, one slide per page.
import { shrinkImage } from './image'
import { rowText } from './slideText'

export interface Block {
  text: string // empty for a picture
  heading?: boolean
  level?: number // 0 is the document's title, 1 the biggest heading
  list?: boolean // a bullet or numbered point
  image?: string // a picture, as a JPEG data URL
}
export interface SlideText {
  title: string
  bullets: string[]
  image?: string
  section?: boolean
  /** How far each bullet is indented (0 is a main point), when any is. */
  depth?: number[]
  /** Tables on the slide, as rows of cells; the first row is usually the header. */
  tables?: string[][][]
  /** The lecturer's speaker notes for the slide. */
  notes?: string
  /** The picture is the whole slide (a slide-style or scanned PDF), not a picture placed on it. */
  page?: boolean
}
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
const BULLET = /^[•\-–*▪●◦○■□➢►✓]\s*/

/** Reads any supported file. `onStep` reports progress such as "Page 3 of 12". */
export async function extract(file: Blob, kind: FileKind, onStep?: (s: string) => void): Promise<Extracted> {
  if (kind === 'pdf') return readPdf(await file.arrayBuffer(), onStep)
  if (kind === 'docx') return readDocx(new Uint8Array(await file.arrayBuffer()), onStep)
  if (kind === 'pptx') return readPptx(new Uint8Array(await file.arrayBuffer()), onStep)
  if (kind === 'image') return readImage(file, onStep)
  return readText(await file.text())
}

// ---------- pictures: shrunk to a size that reads well and stores small ----------

const MAX_SIDE = 1100

/** Draws a canvas (or part of it) into a JPEG data URL no bigger than MAX_SIDE. */
function canvasToUrl(src: HTMLCanvasElement, sx = 0, sy = 0, sw = src.width, sh = src.height): string {
  const k = Math.min(1, MAX_SIDE / Math.max(sw, sh))
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(sw * k))
  c.height = Math.max(1, Math.round(sh * k))
  const g = c.getContext('2d')!
  g.fillStyle = '#fff'
  g.fillRect(0, 0, c.width, c.height)
  g.drawImage(src, sx, sy, sw, sh, 0, 0, c.width, c.height)
  return c.toDataURL('image/jpeg', 0.8)
}

/** A picture from inside a Word or PowerPoint file. Null for formats browsers can't show (EMF, WMF) and tiny icons. */
async function mediaToUrl(bytes: Uint8Array, name: string): Promise<string | null> {
  const ext = name.toLowerCase().split('.').pop() ?? ''
  const type = ({ png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', webp: 'image/webp', svg: 'image/svg+xml' } as Record<string, string>)[ext]
  if (!type) return null
  try {
    const bmp = await createImageBitmap(new Blob([bytes as BlobPart], { type }))
    if (bmp.width < 48 || bmp.height < 48) { bmp.close(); return null }
    const c = document.createElement('canvas')
    c.width = bmp.width
    c.height = bmp.height
    c.getContext('2d')!.drawImage(bmp, 0, 0)
    bmp.close()
    return canvasToUrl(c)
  } catch { return null }
}

// ---------- PDF ----------

interface Line { text: string; y: number; size: number; x?: number }
interface PdfImage { x0: number; y0: number; x1: number; y1: number; page: number; key: string }

type M = [number, number, number, number, number, number]
const mul = (a: M, b: M): M => [
  a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3],
  a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5],
]

async function readPdf(data: ArrayBuffer, onStep?: (s: string) => void): Promise<Extracted> {
  const pdfjs = await import('pdfjs-dist')
  const { default: workerSrc } = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
  pdfjs.GlobalWorkerOptions.workerSrc = workerSrc
  const task = pdfjs.getDocument({ data: new Uint8Array(data) })
  let doc
  try { doc = await task.promise } catch (e) {
    throw new Error((e as Error).name === 'PasswordException' ? 'This PDF is password protected. Save a copy without a password and try again.' : 'This PDF could not be opened.')
  }
  const { OPS } = pdfjs
  const imageOps = new Set([OPS.paintImageXObject, OPS.paintInlineImageXObject, OPS.paintImageXObjectRepeat])
  const pages: Line[][] = []
  const images: PdfImage[] = []
  let wide = 0 // pages wider than they are tall, as slides are
  try {
    // Pass 1: every page's text as lines, with their position and size, and where its pictures sit.
    for (let n = 1; n <= doc.numPages; n++) {
      onStep?.(`Reading page ${n} of ${doc.numPages}`)
      const page = await doc.getPage(n)
      const [, , pw, ph] = page.view
      if (pw > ph * 1.15) wide++
      const content = await page.getTextContent()
      const lines: Line[] = []
      let text = '', y = 0, x = 0, size = 0
      for (const it of content.items) {
        if (!('str' in it)) continue
        if (!text.trim()) { y = it.transform[5]; x = it.transform[4] }
        text += it.str
        if (it.str.trim()) size = Math.max(size, Math.round(Math.hypot(it.transform[2], it.transform[3]) * 2) / 2 || it.height)
        if (it.hasEOL) { if (clean(text)) lines.push({ text: clean(text), y, x, size }); text = ''; size = 0 }
      }
      if (clean(text)) lines.push({ text: clean(text), y, x, size })
      pages.push(lines)

      const ops = await page.getOperatorList()
      let ctm: M = [1, 0, 0, 1, 0, 0]
      const stack: M[] = []
      for (let i = 0; i < ops.fnArray.length; i++) {
        const fn = ops.fnArray[i], args = ops.argsArray[i] as unknown[]
        if (fn === OPS.save) stack.push(ctm)
        else if (fn === OPS.restore) ctm = stack.pop() ?? ctm
        else if (fn === OPS.transform) ctm = mul(ctm, args as unknown as M)
        else if (fn === OPS.paintFormXObjectBegin) { stack.push(ctm); if (Array.isArray(args?.[0]) && (args[0] as number[]).length === 6) ctm = mul(ctm, args[0] as M) }
        else if (fn === OPS.paintFormXObjectEnd) ctm = stack.pop() ?? ctm
        else if (imageOps.has(fn)) {
          const xs = [ctm[4], ctm[4] + ctm[0], ctm[4] + ctm[2], ctm[4] + ctm[0] + ctm[2]]
          const ys = [ctm[5], ctm[5] + ctm[1], ctm[5] + ctm[3], ctm[5] + ctm[1] + ctm[3]]
          const im = { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys), page: n, key: '' }
          im.key = [im.x0, im.y0, im.x1, im.y1].map((v) => Math.round(v / 4)).join(',')
          // Icons, bullets and rules are too small to be worth showing.
          if (im.x1 - im.x0 >= 60 && im.y1 - im.y0 >= 45 && (im.x1 - im.x0) * (im.y1 - im.y0) >= pw * ph * 0.015) images.push(im)
        }
      }
      page.cleanup()
    }

    // Pages with no text layer are pictures (a scanned handout, slides exported as images): read them with OCR.
    const wordsOn = (ls: Line[]) => ls.map((l) => l.text).join(' ').split(/\s+/).filter(Boolean).length
    const blank = pages.map((ls, i) => (wordsOn(ls) < 3 ? i : -1)).filter((i) => i >= 0)
    if (blank.length && blank.length <= 150) {
      const ocr = await ocrWorker(onStep)
      try {
        for (const i of blank) {
          onStep?.(`Reading the text on page ${i + 1} of ${pages.length}`)
          const page = await doc.getPage(i + 1)
          const vp = page.getViewport({ scale: 2 })
          const canvas = document.createElement('canvas')
          canvas.width = Math.ceil(vp.width)
          canvas.height = Math.ceil(vp.height)
          await page.render({ canvas, viewport: vp }).promise
          page.cleanup()
          const { data } = await ocr.recognize(canvas)
          const read = ocrLines(data.text)
          // No font sizes from OCR (size 0), so the first short line is taken as the page's title.
          if (read.length) pages[i] = read.map((t, k) => ({ text: t, y: -k, size: 0 }))
        }
      } finally { await ocr.terminate() }
    }

    const allLines = pages.flat()
    const words = wordsOn(allLines)
    if (words < 5) throw new Error('No text could be found in this PDF, even in its pictures. If it is a scan, try a sharper copy.')

    // Running headers and footers (course names, page numbers) repeat on most pages and aren't part of the notes.
    const norm = (t: string) => t.toLowerCase().replace(/\d+/g, '#')
    const edgeCount = new Map<string, number>()
    for (const ls of pages) {
      new Set([...ls.slice(0, 2), ...ls.slice(-2)].map((l) => norm(l.text))).forEach((k) => edgeCount.set(k, (edgeCount.get(k) ?? 0) + 1))
    }
    const repeated = (l: Line) => pages.length >= 3 && (edgeCount.get(norm(l.text)) ?? 0) >= Math.max(3, pages.length * 0.5)
    const pageNum = /^(page\s*)?\d+(\s*(of|\/)\s*\d+)?$/i
    for (let i = 0; i < pages.length; i++) pages[i] = pages[i].filter((l) => !pageNum.test(l.text) && !repeated(l))

    // A logo in the same spot on many pages is decoration.
    const imgCount = new Map<string, number>()
    images.forEach((im) => imgCount.set(im.key, (imgCount.get(im.key) ?? 0) + 1))
    const kept = images.filter((im) => !(pages.length >= 3 && (imgCount.get(im.key) ?? 0) >= Math.max(3, pages.length * 0.4)))

    // Lecture slides saved as PDF have landscape pages or few words on each page: each page becomes a slide,
    // shown as a picture of itself. Dense slides (over 110 words a page) are still slides when the pages are wide.
    const slideLike = (pages.length > 1 && words / pages.length < 110) || (wide >= pages.length * 0.6 && words / pages.length < 400)
    const body = typicalSize(allLines)
    const levels = headingLevels(allLines, body)
    const blocks: Block[] = []
    const slides: SlideText[] = []

    for (let n = 1; n <= pages.length; n++) {
      const lines = pages[n - 1]
      const pageImgs = slideLike ? [] : kept.filter((im) => im.page === n)
      let shots: { y: number; url: string }[] = []
      if (slideLike || pageImgs.length) {
        onStep?.(`Saving pictures from page ${n} of ${pages.length}`)
        const page = await doc.getPage(n)
        const vp = page.getViewport({ scale: slideLike ? 1.4 : 2 })
        const canvas = document.createElement('canvas')
        canvas.width = Math.ceil(vp.width)
        canvas.height = Math.ceil(vp.height)
        await page.render({ canvas, viewport: vp }).promise
        if (slideLike) shots = [{ y: Infinity, url: canvasToUrl(canvas) }]
        else {
          shots = pageImgs.map((im) => {
            const [a, b] = vp.convertToViewportPoint(im.x0, im.y0) as number[], [c, d] = vp.convertToViewportPoint(im.x1, im.y1) as number[]
            const x = Math.max(0, Math.min(a, c)), y = Math.max(0, Math.min(b, d))
            return { y: im.y1, url: canvasToUrl(canvas, x, y, Math.max(1, Math.min(canvas.width - x, Math.abs(c - a))), Math.max(1, Math.min(canvas.height - y, Math.abs(d - b)))) }
          })
        }
        page.cleanup()
      }

      if (slideLike) {
        // The title is the biggest line near the top (a small course name or date can sit above it).
        // Text boxes on a slide can be drawn in any order, so it is read top to bottom, then left to right.
        lines.sort((a, b) => (Math.abs(a.y - b.y) < Math.max(2, Math.min(a.size, b.size) * 0.4) ? (a.x ?? 0) - (b.x ?? 0) : b.y - a.y))
        const top = lines.slice(0, 3).filter((l) => l.text.length < 90)
        const biggest = top.reduce<Line | null>((a, l) => (!a || l.size > a.size ? l : a), null)
        const first = biggest && biggest.size > body * 1.1 ? biggest : lines[0]?.text.length < 90 ? lines[0] : undefined
        const title = first ? first.text : `Page ${n}`
        const { bullets, depth } = joinIndented(lines.filter((l) => l !== first))
        slides.push({ title, bullets, ...(depth.some(Boolean) ? { depth } : {}), image: shots[0]?.url, page: true, section: !bullets.length && n > 1 })
        blocks.push({ text: title, heading: true, level: !bullets.length && n > 1 ? 1 : n === 1 ? 0 : 3 })
        if (shots[0]) blocks.push({ text: '', image: shots[0].url })
        bullets.forEach((b) => blocks.push({ text: b, list: true }))
        continue
      }
      // Text and pictures in the order they sit on the page, top to bottom.
      const sorted = shots.sort((a, b) => b.y - a.y)
      let si = 0
      const flushShots = (above: number) => { while (si < sorted.length && sorted[si].y >= above) blocks.push({ text: '', image: sorted[si++].url }) }
      for (const b of linesToBlocks(lines, body, levels)) { flushShots(b.y); blocks.push(b.block) }
      flushShots(-Infinity)
    }
    return { blocks: blocks.filter((b) => b.text || b.image), slides }
  } finally { await task.destroy() }
}

/** The size most of the text is set in. */
function typicalSize(lines: Line[]): number {
  const count = new Map<number, number>()
  lines.filter((l) => l.size > 0).forEach((l) => count.set(l.size, (count.get(l.size) ?? 0) + l.text.length))
  return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 10
}

/** Bigger text is a heading: the biggest size is level 1, the next level 2, and so on. */
function headingLevels(lines: Line[], body: number): Map<number, number> {
  const sizes = [...new Set(lines.filter((l) => l.size > 0 && l.size >= body * 1.15 && l.text.length < 120).map((l) => l.size))].sort((a, b) => b - a)
  return new Map(sizes.map((s, i) => [s, Math.min(3, i + 1)]))
}

/** Joins a page's lines into headings, paragraphs and list items, using the gaps between lines. */
function linesToBlocks(lines: Line[], body: number, levels: Map<number, number>): { y: number; block: Block }[] {
  const out: { y: number; block: Block }[] = []
  const lens = lines.map((l) => l.text.length).sort((a, b) => a - b)
  const typical = lens[Math.floor(lens.length * 0.75)] ?? 80
  let cur: { y: number; block: Block } | null = null
  let prev: Line | null = null
  for (const l of lines) {
    const lvl = levels.get(l.size)
    const numbered = l.size <= body * 1.05 && /^\d+(\.\d+)+\.?\s+[A-Z]/.test(l.text) && l.text.split(' ').length <= 12 && !/[.,;:]$/.test(l.text)
    if ((lvl && l.text.split(' ').length <= 16) || numbered) {
      const last = out[out.length - 1]
      // A heading that wraps onto a second line continues the one before it.
      if (!cur && last?.block.heading && prev?.size === l.size && last.y - l.y < l.size * 2.6) { last.block.text += ` ${l.text}`; prev = l; continue }
      if (cur) out.push(cur)
      cur = null
      out.push({ y: l.y, block: { text: l.text, heading: true, level: lvl ?? Math.min(3, levels.size + 1) } })
      prev = l
      continue
    }
    const gap = prev ? prev.y - l.y : 0
    const bullet = BULLET.test(l.text) || /^(\d+|[a-z])[.)]\s/.test(l.text)
    const c: { y: number; block: Block } | null = cur
    const sentenceEnd = !!c && /[.!?:]["”’)]?$/.test(c.block.text) && (prev?.text.length ?? 0) < typical * 0.8
    if (!c || bullet || gap > l.size * 1.9 || gap < -l.size || sentenceEnd) {
      if (c) out.push(c)
      cur = { y: l.y, block: { text: l.text.replace(BULLET, ''), list: bullet || undefined } }
    } else {
      const t = c.block.text
      c.block.text = t.endsWith('-') && /[a-z]-$/.test(t) ? t.slice(0, -1) + l.text : `${t} ${l.text}`
    }
    prev = l
  }
  if (cur) out.push(cur)
  return out
}

/**
 * A slide page's lines as points, keeping how far each is indented: a line starting further right than
 * the page's main points is a sub-point. Lines that carry on a point are joined to it.
 */
function joinIndented(lines: Line[]): { bullets: string[]; depth: number[] } {
  const starts = lines.filter((l, i) => i === 0 || BULLET.test(l.text) || /^\d+[.)]\s/.test(l.text)).map((l) => l.x ?? 0)
  const left = starts.length ? Math.min(...starts) : 0
  const bullets: string[] = [], depth: number[] = []
  for (const l of lines) {
    const bullet = BULLET.test(l.text) || /^\d+[.)]\s/.test(l.text)
    const t = l.text.replace(BULLET, '')
    const last = bullets[bullets.length - 1]
    if (!bullets.length || bullet || /[.!?:]$/.test(last) || (/^[A-Z]/.test(t) && last.length < 40)) {
      bullets.push(t)
      depth.push(l.x !== undefined && l.x - left > 14 ? 1 : 0)
    } else bullets[bullets.length - 1] += ` ${t}`
  }
  const keep = bullets.map((b, i) => (b.length > 1 ? i : -1)).filter((i) => i >= 0)
  return { bullets: keep.map((i) => bullets[i]), depth: keep.map((i) => depth[i]) }
}

function joinLines(lines: string[]): string[] {
  const out: string[] = []
  for (const l of lines) {
    const bullet = BULLET.test(l) || /^\d+[.)]\s/.test(l)
    const t = l.replace(BULLET, '')
    if (!out.length || bullet || /[.!?:]$/.test(out[out.length - 1]) || (/^[A-Z]/.test(t) && out[out.length - 1].length < 40)) out.push(t)
    else out[out.length - 1] += ` ${t}`
  }
  return out.filter((x) => x.length > 1)
}

function looksLikeHeading(l: string): boolean {
  if (l.length > 90 || l.length < 3 || /[.,;]$/.test(l)) return false
  if (/^(\d+(\.\d+)*|[IVX]+\.|chapter|section|part|lecture|week|topic|unit)\b/i.test(l) && l.split(' ').length <= 12) return true
  const words = l.split(' ')
  return words.length <= 8 && words.filter((w) => /^[A-Z0-9]/.test(w)).length >= Math.ceil(words.length * 0.6) && !/^[A-Z][a-z]+ [a-z]/.test(l)
}

// ---------- Word and PowerPoint (both are zipped XML) ----------

type Files = Record<string, Uint8Array>
async function unzip(data: Uint8Array): Promise<Files> {
  const { unzipSync } = await import('fflate')
  try { return unzipSync(data) } catch { throw new Error('This file could not be opened. It may be damaged, or saved in an older format (.doc or .ppt): save it as .docx or .pptx and try again.') }
}
const xml = (b: Uint8Array | undefined) => b ? new DOMParser().parseFromString(new TextDecoder().decode(b), 'application/xml') : null
const all = (el: Document | Element, tag: string) => Array.from(el.getElementsByTagName(tag))

/** A part's relationship id → file path map, from e.g. word/_rels/document.xml.rels. */
function rels(files: Files, part: string): Map<string, string> {
  const dir = part.slice(0, part.lastIndexOf('/'))
  const r = xml(files[`${dir}/_rels/${part.slice(dir.length + 1)}.rels`])
  if (!r) return new Map()
  return new Map(all(r, 'Relationship').map((x) => {
    const t = x.getAttribute('Target') ?? ''
    const path: string[] = []
    for (const p of (t.startsWith('/') ? t.slice(1) : `${dir}/${t}`).split('/')) { if (p === '..') path.pop(); else if (p !== '.') path.push(p) }
    return [x.getAttribute('Id') ?? '', path.join('/')]
  }))
}

async function readDocx(data: Uint8Array, onStep?: (s: string) => void): Promise<Extracted> {
  const files = await unzip(data)
  const doc = xml(files['word/document.xml'])
  if (!doc) throw new Error('This doesn’t look like a Word document.')
  // Style ids → heading levels, from the names Word gives them ("heading 1", "Title"), whatever language the ids are in.
  const styleLevel = new Map<string, number>()
  const styles = xml(files['word/styles.xml'])
  if (styles) for (const s of all(styles, 'w:style')) {
    const id = s.getAttribute('w:styleId') ?? ''
    const name = (s.getElementsByTagName('w:name')[0]?.getAttribute('w:val') ?? '').toLowerCase()
    const outline = s.getElementsByTagName('w:outlineLvl')[0]?.getAttribute('w:val')
    const m = name.match(/^heading (\d)$/)
    if (name === 'title') styleLevel.set(id, 0)
    else if (m) styleLevel.set(id, Number(m[1]))
    else if (outline != null && Number(outline) < 9) styleLevel.set(id, Number(outline) + 1)
  }
  const relMap = rels(files, 'word/document.xml')
  const media = new Map<string, string | null>()
  const blocks: Block[] = []
  const paras = all(doc, 'w:p')
  for (let i = 0; i < paras.length; i++) {
    const p = paras[i]
    if (i % 200 === 0) onStep?.(`Reading paragraph ${i + 1} of ${paras.length}`)
    let text = ''
    for (const n of all(p, '*')) {
      if (n.tagName === 'w:t') text += n.textContent ?? ''
      else if (n.tagName === 'w:tab' || n.tagName === 'w:br') text += ' '
    }
    text = clean(text)
    const style = p.getElementsByTagName('w:pStyle')[0]?.getAttribute('w:val') ?? ''
    const own = p.getElementsByTagName('w:pPr')[0]?.getElementsByTagName('w:outlineLvl')[0]?.getAttribute('w:val')
    let level = styleLevel.get(style) ?? (own != null && Number(own) < 9 ? Number(own) + 1 : /^heading\d$/i.test(style) ? Number(style.slice(-1)) : undefined)
    const listed = p.getElementsByTagName('w:numPr').length > 0
    // A short bold line on its own reads as a small heading.
    if (level === undefined && text.length < 70 && !listed && looksLikeHeading(text) && all(p, 'w:b').length > 0) level = 3
    if (text) blocks.push(level !== undefined ? { text, heading: true, level: Math.max(0, Math.min(4, level)) } : { text, list: listed || undefined })
    // Pictures sit inside the paragraph that anchors them.
    for (const blip of all(p, 'a:blip')) {
      const target = relMap.get(blip.getAttribute('r:embed') ?? '')
      if (!target || !files[target]) continue
      if (!media.has(target)) media.set(target, await mediaToUrl(files[target], target))
      const url = media.get(target)
      if (url) blocks.push({ text: '', image: url })
    }
  }
  if (!blocks.some((b) => b.text)) throw new Error('This Word document has no text in it.')
  return { blocks, slides: [] }
}

/** Where a shape sits on its slide (EMU), from its own transform or, for a placeholder, its layout's. */
type Pos = { x: number; y: number }
const offOf = (el: Element): Pos | null => {
  const o = el.getElementsByTagName('a:off')[0]
  return o ? { x: Number(o.getAttribute('x')) || 0, y: Number(o.getAttribute('y')) || 0 } : null
}
const phOf = (el: Element) => {
  const ph = el.getElementsByTagName('p:ph')[0]
  return ph ? { type: ph.getAttribute('type') ?? 'body', idx: ph.getAttribute('idx') ?? '' } : null
}

/** A shape's paragraphs with their indent level, skipping empty ones. */
const parasOf = (el: Element) => all(el, 'a:p')
  .map((p) => ({ text: clean(all(p, 'a:t').map((t) => t.textContent ?? '').join('')), lvl: Number(p.getElementsByTagName('a:pPr')[0]?.getAttribute('lvl') ?? 0) || 0 }))
  .filter((p) => p.text)

async function readPptx(data: Uint8Array, onStep?: (s: string) => void): Promise<Extracted> {
  const files = await unzip(data)
  const pres = xml(files['ppt/presentation.xml'])
  if (!pres) throw new Error('This doesn’t look like a PowerPoint file.')
  const presRels = rels(files, 'ppt/presentation.xml')
  const order = all(pres, 'p:sldId').map((s) => presRels.get(s.getAttribute('r:id') ?? '') ?? '').filter((p) => files[p])
  const media = new Map<string, string | null>()
  const uses = new Map<string, number>() // picture → number of slides it is on
  const layouts = new Map<string, { type: string; ph: Map<string, Pos> }>()
  const raw: (Omit<SlideText, 'image' | 'section'> & { pics: string[]; section: boolean })[] = []
  for (let i = 0; i < order.length; i++) {
    onStep?.(`Reading slide ${i + 1} of ${order.length}`)
    const path = order[i]
    const s = xml(files[path])
    if (!s) continue
    const relMap = rels(files, path)
    const layoutPath = [...relMap.values()].find((t) => t.includes('slideLayouts/')) ?? ''
    if (!layouts.has(layoutPath)) {
      const lay = xml(files[layoutPath])
      const ph = new Map<string, Pos>()
      for (const sp of lay ? all(lay, 'p:sp') : []) {
        const h = phOf(sp), at = offOf(sp)
        if (h && at) { ph.set(`t:${h.type}`, at); if (h.idx) ph.set(`i:${h.idx}`, at) }
      }
      layouts.set(layoutPath, { type: lay?.getElementsByTagName('p:sldLayout')[0]?.getAttribute('type') ?? '', ph })
    }
    const layout = layouts.get(layoutPath)!

    let title = ''
    const items: { text: string; lvl: number }[] = []
    const tables: string[][][] = []
    const pics: string[] = []
    // Shapes are read in the order they sit on the slide (top to bottom, then left to right), not the
    // order they were added in, so a text box added last but placed at the top is read first.
    const place = (el: Element): Pos => {
      const own = el.tagName === 'p:grpSp' ? offOf(el.getElementsByTagName('p:grpSpPr')[0] ?? el) : offOf(el)
      if (own) return own
      const h = phOf(el)
      if (h?.type === 'title' || h?.type === 'ctrTitle') return { x: 0, y: -1 }
      return (h && (layout.ph.get(`i:${h.idx}`) ?? layout.ph.get(`t:${h.type}`))) ?? { x: 0, y: 0 }
    }
    const visit = async (parent: Element) => {
      const kids = Array.from(parent.children).filter((el) => ['p:sp', 'p:graphicFrame', 'p:pic', 'p:grpSp'].includes(el.tagName))
        .map((el) => ({ el, at: place(el) }))
        .sort((a, b) => (Math.abs(a.at.y - b.at.y) < 150_000 ? a.at.x - b.at.x : a.at.y - b.at.y))
      for (const { el } of kids) {
        if (el.tagName === 'p:grpSp') { await visit(el); continue }
        if (el.tagName === 'p:pic') {
          const target = relMap.get(el.getElementsByTagName('a:blip')[0]?.getAttribute('r:embed') ?? '')
          if (!target || !files[target]) continue
          if (!media.has(target)) media.set(target, await mediaToUrl(files[target], target))
          if (media.get(target) && !pics.includes(target)) { pics.push(target); uses.set(target, (uses.get(target) ?? 0) + 1) }
          continue
        }
        const tbl = el.getElementsByTagName('a:tbl')[0]
        if (tbl) {
          const rows = all(tbl, 'a:tr').map((tr) => all(tr, 'a:tc').map((tc) => parasOf(tc).map((p) => p.text).join(' '))).filter((r) => r.some(Boolean))
          if (rows.length) tables.push(rows)
          continue
        }
        // SmartArt keeps its text in a separate part, linked from the frame.
        const dm = el.getElementsByTagName('dgm:relIds')[0]?.getAttribute('r:dm')
        if (dm) {
          const d = xml(files[relMap.get(dm) ?? ''])
          for (const pt of d ? all(d, 'dgm:pt') : []) {
            const type = pt.getAttribute('type')
            if (type && type !== 'node') continue
            const t = parasOf(pt).map((p) => p.text).join(' ')
            if (t) items.push({ text: t, lvl: 0 })
          }
          continue
        }
        const h = phOf(el)
        const paras = parasOf(el)
        if (!paras.length || h?.type === 'sldNum' || h?.type === 'dt' || h?.type === 'ftr') continue
        if (!title && (h?.type === 'title' || h?.type === 'ctrTitle')) title = paras.map((p) => p.text).join(' ')
        else items.push(...paras)
      }
    }
    const tree = s.getElementsByTagName('p:spTree')[0]
    if (tree) await visit(tree)

    // The lecturer's speaker notes: the body text of the slide's notes page.
    const notesDoc = xml(files[[...relMap.values()].find((t) => t.includes('notesSlides/')) ?? ''])
    const notes = notesDoc ? all(notesDoc, 'p:sp').filter((sp) => phOf(sp)?.type === 'body').flatMap((sp) => parasOf(sp).map((p) => p.text)).join('\n').trim() : ''

    if (!title && !items.length && !pics.length && !tables.length) continue
    if (!title) title = items[0]?.text.length < 80 ? items.shift()!.text : `Slide ${i + 1}`
    const base = items.length ? Math.min(...items.map((p) => p.lvl)) : 0
    const depth = items.map((p) => Math.min(3, p.lvl - base))
    raw.push({
      title, bullets: items.map((p) => p.text), ...(depth.some(Boolean) ? { depth } : {}), ...(tables.length ? { tables } : {}), ...(notes ? { notes } : {}),
      pics, section: i > 0 && (layout.type === 'secHead' || (!items.length && !pics.length && !tables.length)),
    })
  }
  if (!raw.length) throw new Error('This PowerPoint has no text on its slides.')
  // A logo placed on most slides is decoration, not content.
  const decor = (t: string) => raw.length >= 4 && (uses.get(t) ?? 0) >= raw.length * 0.5
  const slides: SlideText[] = []
  const blocks: Block[] = []
  raw.forEach((r, i) => {
    const { pics: names, ...slide } = r
    const pics = names.filter((t) => !decor(t)).map((t) => media.get(t)!)
    slides.push({ ...slide, image: pics[0] })
    // Section slides start a new part; other slides become subheadings inside one. Table rows and the
    // speaker notes are kept as text too, so they can be read in Focus mode and drafted into cards.
    blocks.push({ text: r.title, heading: true, level: r.section ? 1 : i === 0 ? 0 : 3 })
    r.bullets.forEach((b) => blocks.push({ text: b, list: true }))
    r.tables?.forEach((t) => (t.length > 1 ? t.slice(1) : t).forEach((row) => { const x = rowText(t.length > 1 ? t[0] : [], row); if (x) blocks.push({ text: x, list: true }) }))
    if (r.notes) r.notes.split('\n').forEach((n) => blocks.push({ text: n }))
    pics.forEach((url) => blocks.push({ text: '', image: url }))
  })
  return { blocks, slides }
}

// ---------- photos of notes ----------

/** Tesseract, with everything it needs shipped with DearIvy (no CDN), so pictures can be read offline too. */
async function ocrWorker(onStep?: (s: string) => void) {
  const [{ createWorker }, { default: workerPath }, { default: corePath }] = await Promise.all([
    import('tesseract.js'), import('tesseract.js/dist/worker.min.js?url'), import('tesseract.js-core/tesseract-core-simd-lstm.wasm.js?url'),
  ])
  const langPath = new URL('./tessdata', location.href.replace(/[?#].*$/, '').replace(/[^/]*$/, '')).href
  return createWorker('eng', 1, {
    workerPath, corePath, langPath, gzip: true,
    logger: (m: { status: string; progress: number }) => { if (m.status === 'recognizing text') onStep?.(`Reading the text · ${Math.round(m.progress * 100)}%`) },
  })
}

/** OCR output as clean lines, without the specks and stray marks it reads as one-letter lines. */
const ocrLines = (text: string) => text.split('\n').map(clean).filter((l) => l.length > 1 && /[a-z0-9]{2}/i.test(l))

async function readImage(file: Blob, onStep?: (s: string) => void): Promise<Extracted> {
  const image = await shrinkImage(file as File, 1600, 0.82)
  onStep?.('Reading the text in your picture')
  const worker = await ocrWorker(onStep)
  try {
    const { data } = await worker.recognize(image)
    const lines = ocrLines(data.text)
    if (!lines.length) throw new Error('No text could be found in this picture. Try a sharper, well-lit photo.')
    const [first, ...rest] = lines
    return {
      blocks: [{ text: '', image }, ...textBlocks(lines.join('\n'))],
      slides: [{ title: first.length < 80 ? first : 'Your picture', bullets: joinLines(first.length < 80 ? rest : lines), image, page: true }],
      image,
    }
  } finally { await worker.terminate() }
}

// ---------- plain text and Markdown ----------

function readText(raw: string): Extracted {
  const text = raw.replace(/\r\n?/g, '\n')
  if (/^\s*\{\\rtf/.test(text)) return readText(text.replace(/\\par[d]?/g, '\n').replace(/\{\\[^{}]*\}|\\[a-z]+-?\d* ?|[{}]/g, ''))
  const blocks = textBlocks(text)
  if (!blocks.length) throw new Error('This file is empty.')
  return { blocks, slides: [] }
}

function textBlocks(text: string): Block[] {
  const blocks: Block[] = []
  for (const chunk of text.split(/\n\s*\n/)) {
    const lines = chunk.split('\n').map((l) => l.trim()).filter(Boolean)
    if (!lines.length) continue
    let para: string[] = []
    const flush = () => { if (para.length) blocks.push({ text: clean(para.join(' ')) }); para = [] }
    for (const l of lines) {
      const md = l.match(/^(#{1,6})\s+(.*)$/)
      if (md) { flush(); blocks.push({ text: clean(md[2]), heading: true, level: md[1].length }); continue }
      if (/^[-*+•]\s+|^\d+[.)]\s+/.test(l)) { flush(); blocks.push({ text: clean(l.replace(/^[-*+•]\s+|^\d+[.)]\s+/, '')), list: true }); continue }
      para.push(l.replace(/\*\*|__|`/g, ''))
    }
    if (para.length === 1 && lines.length === 1 && looksLikeHeading(para[0])) { blocks.push({ text: clean(para[0]), heading: true, level: 2 }); para = [] }
    flush()
  }
  return blocks
}
