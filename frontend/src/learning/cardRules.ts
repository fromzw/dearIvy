// Study card tiers and the checks every drafted card must pass before it is kept (Section 4.8.1,
// Tables 4.11 and 4.12). Plain functions with no browser or server code, so the card server
// (functions/lib/cards.ts) and the app's own drafting (cards.ts) use the same rules.

export type Tier = 1 | 2 | 3 | 4 | 5

/** Card difficulty tiers, from the revised Bloom's taxonomy (Table 4.11). Create is left out. */
export const TIERS: Record<Tier, { level: string; stem: string }> = {
  1: { level: 'Remember', stem: 'What is …? / Define …' },
  2: { level: 'Understand', stem: 'Explain in your own words why …' },
  3: { level: 'Apply', stem: 'Use … to solve this example: …' },
  4: { level: 'Analyse', stem: 'Compare … and …; what is the difference?' },
  5: { level: 'Evaluate', stem: 'Which approach is better for … and why?' },
}

/** A card as drafted, before it is checked. source is the sentence of the note it is based on. */
export interface DraftCard { tier: Tier; question: string; answer: string; hint: string; source: string }

export const LIMITS = { question: 300, answer: 600, hint: 600, source: 600 } // Table 4.7
export const MIN_PER_TIER = 2 // fewer accepted cards than this and the tier is drafted once more
export const PER_TIER = 3 // cards asked for at each tier

const STOP = new Set(('a an the and or but if of to in on at by for with from as is are was were be been being it its this that these those ' +
  'which who whom what when where why how than then so such not no can could may might must shall should will would do does did ' +
  'has have had into onto over under about between through during before after above below up down out off very also only just ' +
  'more most less least many much some any each every all both either neither one two their there they them he she his her we our you your i').split(' '))

/** Lower case, straight quotes, one space: how text is compared. */
export const normalize = (s: string) => s.toLowerCase().replace(/[‘’`]/g, "'").replace(/[“”]/g, '"').replace(/[^\p{L}\p{N}'"%.\s-]/gu, ' ').replace(/\s+/g, ' ').trim()
// Chinese and Japanese aren't written with spaces, so each of their characters counts as a word.
const wordsOf = (s: string) => normalize(s).replace(/([\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])/gu, ' $1 ').split(/\s+/).map((w) => w.replace(/^[.'"-]+|[.'"-]+$/g, '')).filter(Boolean)
/** Words that carry meaning (not "the", "is", "of" …). */
const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u
export const contentWords = (s: string) => wordsOf(s).filter((w) => (w.length > 2 || CJK.test(w)) && !STOP.has(w))

function jaccard(a: string, b: string) {
  const x = new Set(wordsOf(a)), y = new Set(wordsOf(b))
  if (!x.size && !y.size) return 1
  let both = 0
  for (const w of x) if (y.has(w)) both++
  return both / (x.size + y.size - both)
}

/** The script most letters are written in, and for Latin text whether it reads as English. */
export function languageOf(s: string): string {
  const counts: Record<string, number> = {}
  for (const ch of s) {
    const script = /\p{Script=Latin}/u.test(ch) ? 'latin' : /\p{Script=Han}|\p{Script=Hiragana}|\p{Script=Katakana}/u.test(ch) ? 'cjk'
      : /\p{Script=Hangul}/u.test(ch) ? 'hangul' : /\p{Script=Arabic}/u.test(ch) ? 'arabic' : /\p{Script=Cyrillic}/u.test(ch) ? 'cyrillic'
        : /\p{Script=Tamil}/u.test(ch) ? 'tamil' : /\p{Script=Devanagari}/u.test(ch) ? 'devanagari' : /\p{Script=Thai}/u.test(ch) ? 'thai'
          : /\p{L}/u.test(ch) ? 'other' : null
    if (script) counts[script] = (counts[script] ?? 0) + 1
  }
  const top = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'none'
  if (top !== 'latin') return top
  const ws = wordsOf(s)
  const english = ws.filter((w) => STOP.has(w)).length / Math.max(1, ws.length)
  return english >= 0.12 ? 'english' : 'latin'
}

export type Rejection = 'schema' | 'grounding' | 'giveaway' | 'vague' | 'duplicate' | 'language'

// A question that points at the material instead of asking about something in it: "the notes", "this part", "the author".
const POINTS_AT_NOTE = /\b(the|this|that|these|above) (notes?|text|passage|part|section|reading|material|slides?|extract|excerpt|author|chapter)\b|\bin this (part|section|chapter)\b/i

/** Checks one drafted card against the note's text (Table 4.12). Returns why it fails, or null if it passes. */
export function check(card: DraftCard, noteText: string, kept: DraftCard[], noteLanguage = languageOf(noteText)): Rejection | null {
  // Schema: every field there, a tier from 1 to 5, and within the length limits.
  const fields = [card.question, card.answer, card.hint, card.source]
  if (fields.some((f) => typeof f !== 'string' || !f.trim()) || ![1, 2, 3, 4, 5].includes(card.tier)) return 'schema'
  if (card.question.length > LIMITS.question || card.answer.length > LIMITS.answer || card.hint.length > LIMITS.hint || card.source.length > LIMITS.source) return 'schema'
  // Grounding: the quoted sentence is in the note, and at least half the answer's content words are too.
  const text = normalize(noteText)
  const src = normalize(card.source).replace(/[.'"]+$/g, '')
  if (src.length < 12 || !text.includes(src)) return 'grounding'
  const inNote = new Set(contentWords(noteText))
  const answerWords = contentWords(card.answer)
  if (answerWords.length && answerWords.filter((w) => inNote.has(w)).length < answerWords.length / 2) return 'grounding'
  // Giveaway: the answer isn't in the question or the hint.
  const ans = normalize(card.answer).replace(/[.'"]+$/g, '')
  if (ans && (normalize(card.question).includes(ans) || normalize(card.hint).includes(ans))) return 'giveaway'
  // Vague: the question names something from its source sentence or its answer (an answer may name what the
  // source only calls "it"), doesn't point at "the notes" instead of
  // asking about them, and the answer says more than the question already does.
  const srcWords = new Set([...contentWords(card.source), ...answerWords])
  if (POINTS_AT_NOTE.test(card.question) || !contentWords(card.question).some((w) => srcWords.has(w))) return 'vague'
  const qWords = new Set(contentWords(card.question))
  if (answerWords.length && answerWords.every((w) => qWords.has(w))) return 'vague'
  // Duplicate: not nearly the same question as a card already kept for this part.
  if (kept.some((k) => jaccard(k.question, card.question) >= 0.8)) return 'duplicate'
  // Language: in the same language as the note.
  if (languageOf(`${card.question} ${card.answer}`) !== noteLanguage) return 'language'
  return null
}

/** Reads whatever came back from a drafting step into cards, dropping anything that isn't card-shaped. */
export function readDrafts(raw: unknown): DraftCard[] {
  const list = Array.isArray(raw) ? raw : raw && typeof raw === 'object' && Array.isArray((raw as { cards?: unknown }).cards) ? (raw as { cards: unknown[] }).cards : []
  return list.flatMap((x): DraftCard[] => {
    if (!x || typeof x !== 'object') return []
    const o = x as Record<string, unknown>
    const tier = Number(o.tier)
    const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
    return [{ tier: tier as Tier, question: str(o.question), answer: str(o.answer), hint: str(o.hint), source: str(o.source) }]
  })
}

/** Keeps the cards that pass every check, in order. */
export function accept(drafts: DraftCard[], noteText: string, already: DraftCard[] = []): { kept: DraftCard[]; rejected: Record<Rejection, number> } {
  const lang = languageOf(noteText)
  const kept: DraftCard[] = []
  const rejected: Record<Rejection, number> = { schema: 0, grounding: 0, giveaway: 0, vague: 0, duplicate: 0, language: 0 }
  for (const d of drafts) {
    const why = check(d, noteText, [...already, ...kept], lang)
    if (why) rejected[why]++
    else kept.push(d)
  }
  return { kept, rejected }
}

/** Tiers with fewer than MIN_PER_TIER accepted cards. */
export const shortTiers = (cards: DraftCard[]): Tier[] =>
  ([1, 2, 3, 4, 5] as Tier[]).filter((t) => cards.filter((c) => c.tier === t).length < MIN_PER_TIER)
