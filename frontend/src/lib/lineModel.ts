// DearIvy's line filter: a small model of our own, trained in ml/linekeep, that tells a line worth studying
// from filler (links, layout labels like "WORKED EXAMPLE", memory-aid questions, page furniture). It runs on
// the device, so it works offline and costs nothing. The features match ml/linekeep/features.py exactly.
import { LINE_MODEL } from './lineModel.weights.ts'

const QUESTION_WORDS = new Set(['can', 'is', 'does', 'do', 'will', 'how', 'what', 'who', 'why', 'where', 'when', 'should', 'could', 'would', 'which'])
const encoder = new TextEncoder()

export function fnv1a(s: string): number {
  let h = 0x811c9dc5
  for (const byte of encoder.encode(s)) {
    h ^= byte
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h >>> 0
}

const isUpper = (c: string) => /\p{Lu}/u.test(c)
const isAlpha = (c: string) => /\p{L}/u.test(c)

export function lineFeatures(raw: string): string[] {
  const line = raw.trim()
  const toks = (line.toLowerCase().match(/[a-z0-9]+/g) ?? []).map((t) => t.replace(/\d/g, '0'))
  const words = line.split(/\s+/).filter(Boolean)
  const chars = [...line]
  const letters = chars.filter(isAlpha)
  const upper = letters.length ? letters.filter(isUpper).length / letters.length : 0
  const digits = chars.length ? chars.filter((c) => /\p{Nd}/u.test(c)).length / chars.length : 0
  const last = chars[chars.length - 1] ?? ''
  const f = toks.map((t) => `w:${t}`)
  for (let i = 0; i + 1 < toks.length; i++) f.push(`b:${toks[i]}_${toks[i + 1]}`)
  f.push(`n:${Math.min(words.length, 12)}`)
  f.push(`end:${last === '?' ? '?' : last === '.' ? '.' : last === ':' ? ':' : /[\p{L}\p{N}]/u.test(last) ? 'a' : 'o'}`)
  f.push(`cap:${Math.min(Math.floor(upper * 4), 3)}`)
  f.push(`dig:${Math.min(Math.floor(digits * 8), 3)}`)
  if (toks.length) f.push(`first:${toks[0]}`)
  if (/https?:\/\/|www\./i.test(line)) f.push('url')
  if (line.includes('@')) f.push('at')
  if (words.length && words.every((w) => isUpper(w[0]) || !isAlpha(w[0]))) f.push('title')
  if (words.length <= 3) f.push('short')
  if (line.includes(':')) f.push('colon')
  if (/\s[/|]\s/.test(line)) f.push('sep')
  const ws = words.filter((w) => w !== '-' && w !== '–')
  if (last === '?') {
    for (const k of [1, 2, 3]) {
      if (ws.length > k + 1 && ws.slice(0, k).every((w) => isUpper(w[0])) && isUpper(ws[k][0]) && QUESTION_WORDS.has(ws[k].replace(/^[:–-]+|[:–-]+$/g, '').toLowerCase())) {
        f.push('label_q')
        break
      }
    }
  }
  if (toks.length && QUESTION_WORDS.has(toks[0])) f.push('starts_q')
  return f
}

export const hashedFeatures = (line: string) => [...new Set(lineFeatures(line).map((x) => fnv1a(x) % LINE_MODEL.dim))].sort((a, b) => a - b)

/** How sure the model is that a line is filler, from 0 to 1. */
export function fillerChance(line: string): number {
  let z = LINE_MODEL.bias
  for (const i of hashedFeatures(line)) z += LINE_MODEL.weights[i] ?? 0
  return 1 / (1 + Math.exp(-z))
}

/** The line is filler, and the model is sure enough to take it out. */
export const isFiller = (line: string) => line.trim().length > 0 && fillerChance(line) >= LINE_MODEL.threshold
