// Drafting study cards for one part of a note (Section 4.8.1).
//
// The card server (functions/lib/cards.ts) drafts three cards at each of the five tiers with a large
// language model and keeps only the ones that pass the checks in cardRules.ts. draftLocal() below is the
// app's own drafting, used straight away when a note is read (so the student can start at once), and
// whenever the card server can't be reached: offline, as a guest, or in the desktop app. It works from
// patterns in the text (definitions, examples, comparisons, advantages and limits), so every card it makes
// quotes the note directly, and it passes through the same checks.
import { accept, type DraftCard, type Tier } from './cardRules.ts'

const sentences = (p: string) => p.match(/[^.!?]+[.!?]+(?=\s|$)|[^.!?]+$/g)?.map((s) => s.trim()).filter(Boolean) ?? []
const cap = (s: string) => s[0].toUpperCase() + s.slice(1)
const words = (s: string) => s.split(/\s+/).filter(Boolean).length
const PRONOUN = /^(it|this|that|these|those|there|they|he|she|we|you|i|which|what|here|one|each|all|some|most|such|other|another)\b/i
// Nouns that start a sentence without naming a concept: "A limitation is that …", "The result is …".
const GENERIC = /^(an?\s+|the\s+)?(main |key |first |second |other |one |big |major )?(limitation|advantage|disadvantage|benefit|problem|result|reason|example|point|idea|goal|aim|difference|answer|question|issue|thing|way|purpose|aim|outcome|effect|rule|step|part|topic|focus|risk)s?$/i
// After a plain "is"/"are", a definition starts like "a …", "the …", "used to …", not "harder" or "important".
const IS_A = /^(an?|the|one|any|some|two|three|several|used|known|called|defined|made|composed|responsible|when|how|what|where|whatever|process|method|technique|type|kind|form|set|way|measure|study|ability|amount|number|part|branch|unit|term|name|collection|group)\b/i
const keepCase = (t: string) => (/^[A-Z]{2,}|^[A-Z][a-z]+[A-Z]/.test(t) ? t : t.toLowerCase())

interface Term { term: string; plural: boolean; article: string; definition: string; sentence: string }

/** "X is …", "X refers to …", "X: …" sentences. */
function definitions(paragraphs: string[]): Term[] {
  const out: Term[] = []
  const seen = new Set<string>()
  for (const p of paragraphs) {
    for (const sen of sentences(p)) {
      if (sen.length > 320 || sen.length < 25) continue
      const colon = p === sen && sen.match(/^([A-Za-z][\w\s()'’/-]{1,48}):\s+(.{15,})$/)
      const def = sen.match(/^(an?\s+|the\s+)?([A-Za-z][\w\s()'’/-]{1,50}?)\s+(is|are|refers to|refer to|means|is defined as|is called|describes)\s+(.{12,})$/i)
      const term = colon ? colon[1].trim()
        : def && (!/^(is|are)$/i.test(def[3]) || IS_A.test(def[4])) && !PRONOUN.test(def[2]) && !GENERIC.test(def[2]) && !/^that\b/i.test(def[4]) && def[2].split(' ').length <= 6 ? def[2].trim() : null
      if (!term || seen.has(term.toLowerCase())) continue
      seen.add(term.toLowerCase())
      out.push({
        term, plural: Boolean(def && /^are$|^refer to$/i.test(def[3])), article: def?.[1]?.toLowerCase() ?? '',
        definition: colon ? cap(colon[2]) : cap(sen), sentence: colon ? p : sen,
      })
    }
  }
  return out
}

const mentions = (sen: string, t: Term) => sen.toLowerCase().includes(t.term.toLowerCase())

/** Drafts cards at every tier the text allows, and keeps the ones that pass the checks. */
export function draftLocal(title: string, paragraphs: string[]): DraftCard[] {
  const all = paragraphs.flatMap(sentences).filter((s) => s.length >= 25 && s.length <= 400)
  const terms = definitions(paragraphs)
  const drafts: DraftCard[] = []
  const add = (tier: Tier, question: string, answer: string, hint: string, source: string) => drafts.push({ tier, question, answer, hint, source })

  // Tier 1, Remember: definitions become "What is …?"
  for (const t of terms.slice(0, 4)) {
    add(1, `What ${t.plural ? 'are' : 'is'} ${t.article}${keepCase(t.term)}?`, t.definition, `It’s defined in “${title}”.`, t.sentence)
  }
  // Tier 2, Understand: say why it matters, in the student's own words.
  const because = all.filter((s) => /\b(because|so that|therefore|which means|this means|as a result|in order to|this is why)\b/i.test(s))
  for (const s of because.slice(0, 3)) {
    const t = terms.find((x) => mentions(s, x))
    const claim = s.split(/\b(because|so that|therefore|which means|this means|as a result|in order to|this is why)\b/i)[0].trim().replace(/[,;:]$/, '')
    const q = t ? `Explain in your own words why ${keepCase(t.term)} works the way “${title}” describes.`
      : claim.split(" ").length >= 3 && !PRONOUN.test(claim) ? `Explain in your own words why this is so: “${claim}”.` : null
    if (q) add(2, q, s, 'Start with the cause, then say what follows from it.', s)
  }
  const body = paragraphs.filter((p) => words(p) > 6).join(' ')
  if (words(body) > 25) {
    const first = sentences(body).slice(0, 3)
    add(2, `Explain the main idea of “${title}” in your own words.`, first.join(' '), 'Start with the main idea, then one detail that supports it.', first[0])
  }
  // Tier 3, Apply: worked examples in the text.
  const examples = all.filter((s) => /\b(for example|for instance|e\.g\.|such as|consider|suppose|imagine)\b/i.test(s))
  for (const s of examples.slice(0, 3)) {
    const t = terms.find((x) => mentions(s, x)) ?? terms[0]
    add(3, t ? `Give an example of ${keepCase(t.term)} and show how it applies.` : `Give an example that applies the idea in “${title}”.`,
      s, t ? `Think of where ${keepCase(t.term)} shows up in practice.` : 'Think of a real case where this happens.', s)
  }
  // Tier 4, Analyse: compare two things the part defines, or a contrast it draws.
  for (let i = 0; i + 1 < terms.length && i < 4; i += 2) {
    const a = terms[i], b = terms[i + 1]
    add(4, `Compare ${keepCase(a.term)} and ${keepCase(b.term)}: what is the difference?`, `${a.definition} ${b.definition}`.slice(0, 600),
      'Say what each one is first, then where they differ.', a.sentence)
  }
  const contrasts = all.filter((s) => /\b(whereas|while|unlike|in contrast|on the other hand|compared (with|to)|differs? from|difference between)\b/i.test(s))
  for (const s of contrasts.slice(0, 2)) {
    add(4, `“${title}” contrasts two ideas. What is the difference between them?`, s, 'Name both sides, then the point where they differ.', s)
  }
  // Tier 5, Evaluate: advantages, limits and judgements.
  const judged = all.filter((s) => /\b(advantage|benefit|better|best|worse|drawback|disadvantage|limitation|weakness|strength|effective|risk|trade-?off)\b/i.test(s))
  for (const s of judged.slice(0, 3)) {
    const t = terms.find((x) => mentions(s, x))
    add(5, t ? `How well does ${keepCase(t.term)} work, and why? Judge it using the strengths or limits in your notes.` : `“${title}” weighs up a strength or a limit. What is it, and do you agree?`,
      s, 'Give a judgement, then the reason from the notes.', s)
  }

  return accept(drafts, paragraphs.join('\n')).kept
}
