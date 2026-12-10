// Drafting study cards for one part of a note (Section 4.8.1).
//
// The card server (functions/lib/cards.ts) drafts cards at each of the five tiers with a large language
// model and keeps only the ones that pass the checks in cardRules.ts. draftLocal() below is the app's own
// drafting, used straight away when a note is read (so the student can start at once), and whenever the
// card server can't be reached: offline, as a guest, or in the desktop app.
//
// It works from sentence patterns: definitions ("X is …", "X prevents …"), reasons ("… because …"),
// examples, contrasts ("Unlike X, Y …"), uses ("… suitable for …") and strengths or limits ("A limitation
// of X is …"). Each card asks about one named idea and its answer is only the part of the sentence that
// answers it, not the whole sentence or paragraph. A pronoun at the start of a clause ("It works because …")
// is replaced by the idea the paragraph is talking about. Every card passes through the same checks.
import { accept, contentWords, type DraftCard, type Tier } from './cardRules.ts'

const sentences = (p: string) => p.match(/[^.!?]+[.!?]+(?=\s|$)|[^.!?]+$/g)?.map((s) => s.trim()).filter(Boolean) ?? []
const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s)
/** Lower-cases the first letter unless the first word is an acronym or a name with capitals inside (TCP, JavaScript). */
const low = (s: string) => (/^[A-Z]{2,}|^[A-Z][a-z]+[A-Z]/.test(s) ? s : s[0].toLowerCase() + s.slice(1))
const end = (s: string) => `${cap(s.trim().replace(/[\s,;:]+$/, '').replace(/[.!?]*$/, ''))}.`
const bare = (s: string) => s.trim().replace(/[\s,;:.!?]+$/, '')
const wordCount = (s: string) => s.split(/\s+/).filter(Boolean).length
const PRONOUN = /^(it|this|that|these|those|there|they|he|she|we|you|i|which|what|here|one|each|all|some|most|such|other|another)\b/i
const LEAD_PRONOUN = /^(it|they|this|these)\b/i
// Nouns that start a sentence without naming a concept: "A limitation is that …", "The result is …".
const GENERIC = /^(an?\s+|the\s+)?(main |key |first |second |other |one |big |major |another )?(limitation|advantage|disadvantage|drawback|weakness|strength|benefit|problem|result|reason|example|point|idea|goal|aim|difference|answer|question|issue|thing|way|purpose|outcome|effect|rule|step|part|topic|focus|risk)s?(\s+(of|with|for|to|in)\b.*)?$/i
// After a plain "is"/"are", a definition starts like "a …", "the …", "used to …", not "harder" or "important".
const IS_A = /^(an?|the|one|any|some|two|three|several|used|known|called|defined|made|composed|responsible|when|how|what|where|whatever|process|method|technique|type|kind|form|set|way|measure|study|ability|amount|number|part|branch|unit|term|name|collection|group)\b/i
// Verbs that say what something does: "Flow control prevents …" becomes "What does flow control do?"
// Only the -s forms: "flow control" and "rate limit" are names, not a subject and a verb.
const NEEDS: Record<string, string> = { requires: 'require', contains: 'contain', 'consists of': 'consist of', includes: 'include', needs: 'need' }
const DOES = 'requires|contains|consists of|includes|needs|prevents|reduces|allows|enables|ensures|stops|protects|converts|determines|produces|increases|decreases|removes|detects|manages|provides|regulates|breaks down|carries|translates|transfers'
/** Lower case, apart from acronyms and names with capitals inside: "First normal form (1NF)" becomes "first normal form (1NF)". */
const keepCase = (t: string) => t.replace(/[^\s()]+/g, (w) => (/[A-Z].*[A-Z0-9]|^[A-Z]{2,}/.test(w) ? w : w.toLowerCase()))

// does: the verb of a "what it does" sentence ("do", or "require" for "X requires …"); empty for a definition.
interface Term { term: string; article: string; plural: boolean; does: string; answer: string; sentence: string }

/** "X is …", "X refers to …", "X prevents …", "X: …" sentences. */
function definitions(paragraphs: string[]): Term[] {
  const out: Term[] = []
  const seen = new Set<string>()
  const subject = (t: string) => !/\b(is|are|was|were|that|which)\b/i.test(t) && !PRONOUN.test(t) && !GENERIC.test(t) && t.split(' ').length <= 6
  for (const p of paragraphs) {
    for (const sen of sentences(p)) {
      if (sen.length > 320 || sen.length < 25) continue
      const colon = p === sen && sen.match(/^([A-Za-z][\w\s()'’/-]{1,48}):\s+(.{15,})$/)
      const def = sen.match(/^(an?\s+|the\s+)?([A-Za-z][\w\s()'’/-]{1,50}?)\s+(is defined as|is called|refers to|refer to|is|are|means|describes)\s+(.{12,})$/i)
      const act = sen.match(new RegExp(`^(an?\\s+|the\\s+)?([A-Za-z][\\w\\s()'’/-]{1,50}?)\\s+(${DOES})\\s+(.{12,})$`, 'i'))
      let t: Omit<Term, 'sentence'> | null = null
      if (colon && subject(colon[1].trim()) && !/\b(is|are|was|were)\b/i.test(colon[1])) t = { term: colon[1].trim(), article: '', plural: false, does: '', answer: end(colon[2]) }
      else if (def && subject(def[2]) && (!/^(is|are)$/i.test(def[3]) || IS_A.test(def[4]) || (/^are$/i.test(def[3]) && /^[a-z-]+s\s+(that|which|who|used|of|in|with|made)\b/i.test(def[4]))) && !/^that\b/i.test(def[4])) {
        t = { term: def[2].trim(), article: def[1]?.toLowerCase() ?? '', plural: /^are$|^refer to$/i.test(def[3]), does: '', answer: end(def[4]) }
      } else if (act && subject(act[2])) {
        const needs = NEEDS[act[3].toLowerCase()]
        t = { term: act[2].trim(), article: act[1]?.toLowerCase() ?? '', plural: false, does: needs ?? 'do', answer: end(needs ? act[4] : `${act[3]} ${act[4]}`) }
      }
      if (!t || seen.has(t.term.toLowerCase())) continue
      seen.add(t.term.toLowerCase())
      out.push({ ...t, sentence: colon ? p : sen })
    }
  }
  return out
}

const has = (s: string, t: Term) => new RegExp(`\\b${t.term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(s)
/** The first known idea a piece of text names. */
const named = (s: string, terms: Term[]) => terms.map((t) => ({ t, at: s.toLowerCase().indexOf(t.term.toLowerCase()) }))
  .filter((x) => x.at >= 0 && has(s, x.t)).sort((a, b) => a.at - b.at)[0]?.t
/** Replaces a leading "it"/"they"/"this" with the idea it stands for. Null if there is none. */
const resolve = (clause: string, t: Term | undefined) => {
  const c = bare(clause)
  if (!LEAD_PRONOUN.test(c)) return PRONOUN.test(c) ? null : c
  return t ? c.replace(LEAD_PRONOUN, keepCase(t.term)) : null
}
/** Words of the first few of the answer, as a hint that doesn't give the whole answer away. */
const opening = (answer: string) => {
  const w = answer.split(/\s+/)
  return w.length >= 6 ? `It starts “${w.slice(0, w.length >= 10 ? 3 : 2).join(' ')} …”.` : null
}

/** Drafts cards at every tier the text allows, and keeps the ones that pass the checks. */
export function draftLocal(title: string, paragraphs: string[]): DraftCard[] {
  void title
  const terms = definitions(paragraphs)
  const drafts: DraftCard[] = []
  const add = (tier: Tier, question: string, answer: string, hint: string, source: string) => drafts.push({ tier, question, answer, hint, source })

  // Each sentence, with the idea its paragraph was last talking about (for "it", "they", "this").
  const all: { s: string; topic?: Term }[] = []
  for (const p of paragraphs) {
    let topic: Term | undefined
    for (const s of sentences(p)) {
      if (s.length >= 25 && s.length <= 400) all.push({ s, topic })
      topic = named(s, terms) ?? topic
    }
  }

  // Tier 1, Remember: "What is …?" and "What does … do?", answered with the definition, not the term again.
  for (const t of terms.slice(0, 6)) {
    const q = t.does ? `What does ${t.article}${keepCase(t.term)} ${t.does}?` : `What ${t.plural ? 'are' : 'is'} ${t.article}${keepCase(t.term)}?`
    add(1, q, t.answer, opening(t.answer) ?? (t.does ? 'Think about the problem it solves.' : 'Think about what kind of thing it is.'), t.sentence)
  }
  // Tier 1: "In slow start, the window doubles …" becomes "What happens in slow start?", and "TCP uses a
  // sliding window …" in a paragraph about flow control becomes "What does TCP use for flow control?"
  for (const { s, topic } of all) {
    const during = s.match(/^(in|during)\s+([A-Za-z][\w\s-]{2,40}?),\s+((?:the|a|an|each|every)\s+.+)$/i)
    if (during && contentWords(during[2]).length && !PRONOUN.test(during[2]) && wordCount(during[3]) >= 4) {
      add(1, `What happens ${during[1].toLowerCase()} ${low(during[2])}?`, end(during[3]), 'Describe the step in order.', s)
      continue
    }
    const uses = s.match(/^(.+?)\s+uses\s+(.{8,})$/i)
    const who = uses && named(uses[1], terms)
    if (uses && who && topic && topic !== who && !has(uses[2], topic)) {
      add(1, `What does ${keepCase(who.term)} use for ${keepCase(topic.term)}?`, end(uses[2]), opening(end(uses[2])) ?? 'Think about the mechanism.', s)
    }
  }
  // Tier 1: "groups such as A, B and C" becomes "Name examples of groups."
  for (const { s } of all) {
    const m = s.match(/((?:[\w-]+\s+){0,2}[\w-]+),?\s+(?:such as|including|like)\s+([^.;:]+?)(?:[.;:]|,\s+(?:which|where|but|and so)\b|$)/i)
    if (!m) continue
    const group = m[1].split(/\s+/).filter((w, i, ws) => contentWords(w).length || i === ws.length - 1).join(' ')
    if (!contentWords(group).length || !/,|\band\b|\bor\b/.test(m[2]) || PRONOUN.test(group)) continue
    // The list ends before the verb when it's the subject: "… such as A, B and C control the rate".
    const list = m[2].split(/\s+(?:is|are|was|were|can|could|will|would|may|might|must|has|have|had|affect|affects|control|controls|determine|determines|cause|causes|make|makes|change|changes)\b/i)[0]
    add(1, `Name some examples of ${low(group)}.`, end(list), 'There are at least two.', s)
  }

  // Tier 2, Understand: why something happens. The answer is the reason, not the whole sentence.
  const REASON = '(?:because|since|as)'
  for (const { s, topic } of all) {
    let effect: string | null = null, cause: string | null = null
    const lead = s.match(new RegExp(`^${REASON}\\s+(.+?),\\s+(.+)$`, 'i'))
    const mid = s.match(/^(.+?),?\s+because\s+(.+)$/i)
    if (lead) { cause = lead[1]; effect = resolve(lead[2], named(lead[1], terms) ?? topic) }
    else if (mid) {
      // "Indexes speed up lookups, but they slow down inserts because …": the reason is for the second claim.
      const but = mid[1].match(/^(.+?),?\s+but\s+(.+)$/i)
      effect = but ? resolve(but[2], named(but[1], terms) ?? topic) : resolve(mid[1], topic)
      cause = mid[2]
    }
    if (effect && cause && wordCount(effect) >= 3 && wordCount(cause) >= 3) {
      // "… lower latency than TCP, which makes it suitable for …": ask about the first claim only.
      effect = effect.replace(/,\s+(which|so|and so)\b.*$/i, '')
      add(2, `Explain why ${low(effect)}.`, end(cause), 'Give the cause, then how it leads to the result.', s)
      continue
    }
    // "X, so Y" / "X; therefore Y" / "X, which means Y": what follows from X.
    const so = s.match(/^(.+?)[,;]\s*(?:so|therefore|as a result|which means|this means|hence|thus)\b,?\s+(.+)$/i)
    const premise = so && resolve(so[1], topic)
    if (so && premise && wordCount(premise) >= 4 && wordCount(so[2]) >= 3) {
      const result = resolve(so[2], named(premise, terms) ?? topic) ?? so[2]
      add(2, `${end(premise)} What follows from this?`, end(result), 'Think about the consequence.', s)
    }
  }

  // Tier 3, Apply: worked examples, and when to use something.
  for (const { s, topic } of all) {
    const ex = s.match(/^(?:for example|for instance|e\.g\.)[,:]?\s+(.+)$/i)
    const t = named(s, terms) ?? topic
    if (ex && t) {
      add(3, `Give an example of ${keepCase(t.term)}, and say why it counts as one.`, end(ex[1]), `Think of where ${keepCase(t.term)} shows up in practice.`, s)
      continue
    }
    const use = s.match(/\b(?:suitable|useful|used|ideal|good|well suited|a good choice)\s+for\s+([^.;]+?)(?:[.;]|,\s|$)/i)
    const who = named(s, terms)
    if (use && who && wordCount(use[1]) >= 2 && !has(use[1], who)) {
      add(3, `Which would you use for ${bare(use[1])}, and why?`, `${cap(keepCase(who.term))}. ${end(s)}`.slice(0, 600), 'Think about which property matters most there.', s)
    }
  }

  // Tier 4, Analyse: contrasts the note draws, and pairs of ideas of the same kind.
  const compared = new Set<string>()
  for (const { s } of all) {
    const unlike = s.match(/^unlike\s+(.+?),\s+(.+)$/i)
    const b = unlike && named(unlike[2], terms)
    const a = unlike && (named(unlike[1], terms)?.term ?? (wordCount(unlike[1]) <= 5 && !PRONOUN.test(unlike[1]) ? bare(unlike[1]) : null))
    if (unlike && a && b && a !== b.term) {
      compared.add([a, b.term].sort().join('|'))
      add(4, `How does ${keepCase(b.term)} differ from ${keepCase(a)}?`, end(unlike[2]), 'Say what each one does, then where they part ways.', s)
      continue
    }
    const two = terms.filter((t) => has(s, t))
    if (two.length >= 2 && /\b(whereas|while|but|in contrast|on the other hand|compared (with|to)|differs? from)\b/i.test(s)) {
      const key = [two[0].term, two[1].term].sort().join('|')
      if (compared.has(key)) continue
      compared.add(key)
      add(4, `What is the difference between ${keepCase(two[0].term)} and ${keepCase(two[1].term)}?`, end(s), 'Name both sides, then the point where they differ.', s)
    }
  }
  // Two defined ideas whose definitions share a kind ("… transport protocol", "… protocol").
  for (let i = 0; i < terms.length; i++) {
    for (let j = i + 1; j < terms.length; j++) {
      const a = terms[i], b = terms[j]
      const key = [a.term, b.term].sort().join('|')
      const kindA = new Set(contentWords(a.answer).slice(0, 4))
      if (compared.has(key) || (a.does === '') !== (b.does === '') || !contentWords(b.answer).slice(0, 4).some((w) => kindA.has(w))) continue
      compared.add(key)
      const say = (t: Term) => `${cap(keepCase(t.term))} ${t.does === 'do' ? '' : t.does ? `${t.does}s ` : t.plural ? 'are ' : 'is '}${low(bare(t.answer))}`
      add(4, `Compare ${keepCase(a.term)} and ${keepCase(b.term)}: how do they differ?`, `${say(a)}, whereas ${low(say(b))}.`.slice(0, 600),
        'Say what each one is first, then where they differ.', a.sentence)
    }
  }

  // Tier 5, Evaluate: strengths and limits, and which of two is better.
  const GOOD = /^(advantage|benefit|strength)/i
  for (const { s, topic } of all) {
    const named5 = s.match(/^(?:an?\s+|the\s+)?(?:main\s+|key\s+|big\s+|major\s+|one\s+|another\s+)?(advantages?|benefits?|strengths?|disadvantages?|drawbacks?|limitations?|weakness(?:es)?|risks?|problems?)\s+(?:of|with)\s+(.+?)\s+(?:is|are)\s+(?:that\s+)?(.+)$/i)
    const plain = s.match(/^(?:an?\s+|the\s+)?(?:main\s+|key\s+|big\s+|major\s+|one\s+|another\s+)?(advantages?|benefits?|strengths?|disadvantages?|drawbacks?|limitations?|weakness(?:es)?|risks?|problems?)\s+(?:is|are)\s+(?:that\s+)?(.+)$/i)
    const kind = named5?.[1] ?? plain?.[1]
    const of = named5 ? named(named5[2], terms)?.term ?? bare(named5[2]) : topic?.term
    const what = named5?.[3] ?? plain?.[2]
    if (kind && of && what && !PRONOUN.test(of)) {
      const answer = resolve(what, terms.find((t) => t.term === of) ?? topic) ?? what
      const good = GOOD.test(kind)
      add(5, good ? `What makes ${keepCase(of)} worth using? Give one strength and say why it matters.` : `What is one weakness of ${keepCase(of)}, and when would it matter?`,
        end(answer.replace(/^[:\s-]+/, '')), good ? 'Think about what it saves or improves.' : 'Think about what goes wrong, and in which situations.', s)
      continue
    }
    const better = s.match(/^(.+?)\s+(?:is|are)\s+(better|more effective|more reliable|faster|slower|cheaper|safer|more efficient|worse)\s+than\s+(.+?)(?:\s+(?:for|when|because|at)\b|,|[.]|$)/i)
    const x = better && named(better[1], terms), y = better && named(better[3], terms)
    if (better && x && y && x !== y) {
      add(5, `Which is ${better[2].toLowerCase()}, ${keepCase(x.term)} or ${keepCase(y.term)}, and why?`, end(s), 'Pick one, then give the reason from your notes.', s)
    }
  }

  return accept(drafts, paragraphs.join('\n')).kept
}
