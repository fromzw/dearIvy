// Ivy's chat, answered on the device until the chat module (RAG over the student's notes) is connected.
// Replies come from simple rules plus a keyword search over the student's own notes, slides and cards,
// so every answer about study content points back to where it was found.
import type { ReviewCard, Topic } from './sample'

export type ChatAction = 'focus' | 'review' | 'read' | 'lecture'

export interface ChatMessage {
  id: string
  from: 'ivy' | 'me'
  text: string
  at: number // ms since epoch
  source?: string // where in the notes the answer came from
  actions?: { label: string; do: ChatAction }[]
}

export interface IvyReply {
  text: string
  source?: string
  actions?: ChatMessage['actions']
  follow?: string[] // suggestions to show after this reply
}

/** What Ivy knows about the student's day when she answers. */
export interface ChatContext {
  now: Date
  name?: string
  reviewsDue: number
  nextPart: string
  topics: Topic[]
  focusMin: number
  /** A study card on screen whose answer the student hasn't revealed yet (the spoiler lock, Section 4.6.6). */
  hiddenCard?: { question: string; answer: string; topic: string; hint?: string } | null
}

export const starters = ['What should I review?', 'Quiz me', 'Plan my next hour', "I'm a bit tired"]

export function newId() {
  return Math.random().toString(36).slice(2, 10)
}

export function greeting(ctx: Pick<ChatContext, 'now' | 'name'>): ChatMessage {
  const h = ctx.now.getHours()
  const part = h < 5 ? 'Still up' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
  const who = ctx.name ? `, ${ctx.name.split(/\s+/)[0]}` : ''
  return {
    id: newId(), from: 'ivy', at: ctx.now.getTime(),
    text: `${part}${who}. I’m Ivy. Ask me about anything in your notes, ask for a quick quiz, or just tell me how you’re feeling.`,
  }
}

// ---------- search over the notes ----------

interface Passage { text: string; source: string; terms: Set<string> }

const stop = new Set(('a an the is are was were be been of to in on at for and or but with by from as it its this that these those what which who whom how why when where ' +
  'do does did can could should would will i me my you your we our they them he she his her about explain tell simply simple mean means meaning define definition ' +
  'please quick quickly give show again more some any into than then so if not no yes just also very much like there here one two get got').split(' '))

const stem = (w: string) => w.replace(/(ies)$/, 'y').replace(/(ing|ed|es|s)$/, '')

function terms(text: string): string[] {
  return (text.toLowerCase().normalize('NFKD').match(/[a-z0-9+]+/g) ?? [])
    .filter((w) => !stop.has(w) && (w.length > 1 || /\d/.test(w))).map(stem)
}

// The student's own uploaded and imported files, set by the app whenever the library changes.
let passages: Passage[] = []
export function setNotePassages(xs: { text: string; source: string }[]) {
  passages = xs.map((p) => ({ ...p, terms: new Set(terms(p.text)) }))
}

// The cards Ivy quizzes from: today's review cards, drafted from the student's notes.
let quizCards: ReviewCard[] = []
export function setQuizCards(cs: ReviewCard[]) { quizCards = cs }

// Words students use that the notes spell differently.
const aliases: Record<string, string> = {
  '3nf': 'third normal form 3nf', '2nf': 'second normal form 2nf', '1nf': 'first normal form 1nf', bcnf: 'boyce codd bcnf',
  normalization: 'normalisation normal form', fd: 'functional dependency', atp: 'atp energy', krebs: 'krebs cycle',
  tcp: 'tcp handshake', 'p-value': 'p-value null hypothesis',
}

function search(q: string): Passage[] {
  const expanded = q.toLowerCase().split(/\s+/).map((w) => aliases[w.replace(/[^a-z0-9-]/g, '')] ?? w).join(' ')
  const qs = [...new Set(terms(expanded))]
  if (!qs.length) return []
  const scored = passages.map((p) => {
    let s = 0
    for (const t of qs) if (p.terms.has(t)) s += 1 + Math.min(1.5, t.length / 6)
    // A glossary or slide whose heading matches the question beats a passing mention.
    if (qs.some((t) => p.text.toLowerCase().startsWith(t))) s += 0.6
    return { p, s: s / Math.sqrt(p.terms.size / 12 + 1) }
  }).filter((x) => x.s > 0.9).sort((a, b) => b.s - a.s)
  return scored.map((x) => x.p)
}

// ---------- conversation rules ----------

const clock = (d: Date) => d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })
const pick = <T,>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)]
let quiz: { q: string; a: string; topic: string } | null = null

// Only topics with answers count: a topic not started has no mastery yet, just the model's starting value.
function weakest(topics: Topic[]) {
  return [...topics].filter((t) => t.level !== 'new').sort((a, b) => a.mastery - b.mastery)[0]
}

type Rule = [RegExp, (ctx: ChatContext, text: string) => IvyReply]

const rules: Rule[] = [
  [/^(hi|hey|hello|yo|hiya|good (morning|afternoon|evening))( there| ivy)?[!. ]*$/i, (ctx) => ({
    text: pick([`Hey! It’s ${clock(ctx.now)}. What are we working on?`, 'Hi there. Want to study something, or just talk for a minute?']),
    follow: ['What should I review?', 'Quiz me', 'Plan my next hour'],
  })],
  [/what time|the time|what day|today'?s date|what date/i, (ctx) => ({
    text: `It’s ${clock(ctx.now)} on ${ctx.now.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' })}.`,
    follow: ['Plan my next hour', 'What should I review?'],
  })],
  [/^(show (me )?the answer|i give up|tell me the answer)/i, () => {
    if (!quiz) return { text: 'There’s no question open right now. Want one?', follow: ['Quiz me'] }
    const q = quiz; quiz = null
    return { text: `The answer: ${q.a}`, source: `${q.topic} review card`, follow: ['Another one', 'Explain it more'] }
  }],
  [/answer|solution|cheat/i, () => ({
    text: 'I’ll keep card answers locked until you’ve had a go yourself. That’s what makes them stick. Want a hint instead?',
    follow: ['Give me a hint', 'Quiz me'],
  })],
  [/\bhint\b/i, () => quiz ? ({
    text: `Here’s a nudge: think about the key words in “${quiz.q}” and where you saw them in your ${quiz.topic} notes.`,
    follow: ['Show me the answer', 'Another one'],
  }) : ({ text: 'Ask me for a quiz first and I’ll give you hints as you go.', follow: ['Quiz me'] })],
  [/quiz|test me|ask me|another one|next question/i, () => {
    if (!quizCards.length) return { text: 'You don’t have any cards yet. Upload notes under Notes & cards and I’ll draft some to quiz you on.', follow: ['Plan my next hour'] }
    const c = pick(quizCards)
    quiz = { q: c.question, a: c.answer, topic: c.topic }
    return { text: `${c.topic}: ${c.question}`, follow: ['Give me a hint', 'Show me the answer'] }
  }],
  [/tired|sleepy|exhausted|burn(t|ed) out|drained/i, (ctx) => ({
    text: ctx.now.getHours() >= 22 || ctx.now.getHours() < 5
      ? 'It’s late, and tired brains don’t store much. One easy card, then sleep is honestly the best study move tonight.'
      : 'That’s okay. Try one short 15-minute focus with something easy, then a proper break away from the screen. Small wins still count.',
    actions: [{ label: 'Flip a few easy cards', do: 'review' }],
    follow: ['Motivate me', 'Plan my next hour'],
  })],
  [/stress|anxious|worried|overwhelm|panic|scared|can'?t do/i, () => ({
    text: 'That sounds heavy. Let’s make it smaller: pick one sub-chapter, not the whole topic. You don’t have to finish everything today, just the next 25 minutes.',
    actions: [{ label: 'Start a focus session', do: 'focus' }],
    follow: ['What should I review?', 'Motivate me'],
  })],
  [/bored|distract|procrastinat|can'?t focus|unmotivated|lazy|motivat/i, () => ({
    text: pick([
      'Start messy. Open the note, read one paragraph, and see how you feel after five minutes. Starting is the hard part.',
      'Twenty-five minutes is small enough to begin and big enough to matter. Put your phone face down and give me one Pomodoro.',
      'You’ve already put in real work this week. One more short session keeps the streak alive.',
    ]),
    actions: [{ label: 'Start a focus session', do: 'focus' }],
    follow: ['Quiz me', 'Plan my next hour'],
  })],
  [/what (should|do) i (review|study|revise)|\breview\b|\bdue\b|\bweak|struggl/i, (ctx) => {
    const w = weakest(ctx.topics)
    if (!w && ctx.topics.length) return {
      text: `You haven’t answered any cards yet, so no topic has a mastery score.${ctx.reviewsDue ? ` ${ctx.reviewsDue} new card${ctx.reviewsDue === 1 ? ' is' : 's are'} ready in Review to get you started.` : ' Finish a part in Focus mode and I’ll check in with a few.'}`,
      actions: ctx.reviewsDue ? [{ label: 'Start reviewing', do: 'review' }] : undefined,
      follow: ['Plan my next hour'],
    }
    if (!w) return { text: 'There’s nothing to review yet. Upload your notes under Notes & cards and I’ll draft study cards from them.', follow: ['Plan my next hour'] }
    return {
      text: `You have ${ctx.reviewsDue} card${ctx.reviewsDue === 1 ? '' : 's'} due. ${w.name} needs the most care right now (${Math.round(w.mastery * 100)}% mastery), so I’d start there and finish with a couple of easy ones.`,
      actions: [{ label: 'Start reviewing', do: 'review' }],
      follow: ['Quiz me', 'Plan my next hour'],
    }
  }],
  [/plan|schedule|next hour|what now|what next|where (do|should) i start/i, (ctx) => !ctx.nextPart ? ({
    text: 'Start by uploading a note under Notes & cards. Then: 25 minutes reading the first part, a 5-minute break, and a few of the cards I draft from it.',
    actions: [{ label: 'Start a focus session', do: 'focus' }],
  }) : ({
    text: `Here’s a simple hour: 25 minutes reading ${ctx.nextPart}, a 5-minute break, then 25 minutes on your ${ctx.reviewsDue} due cards. Done is better than perfect.`,
    actions: [{ label: `Read ${ctx.nextPart}`, do: 'read' }, { label: 'Start a focus session', do: 'focus' }],
    follow: ['What should I review?', 'Quiz me'],
  })],
  [/how (much|long) (have i|did i)|my (week|progress|stats)|how am i doing/i, (ctx) => ({
    text: `You’ve focused for ${Math.floor(ctx.focusMin / 60)} h ${ctx.focusMin % 60} m this week. ${ctx.focusMin >= 600 ? 'That’s your weekly goal done. Amazing.' : `That’s ${Math.round((ctx.focusMin / 600) * 100)}% of your 10-hour goal.`}`,
    follow: ['Plan my next hour', 'Motivate me'],
  })],
  [/\b(open|show|go to)\b.*\b(lecture|slides)\b/i, () => ({
    text: 'Open Lecture mode to go through the slides in your notes. Highlight anything unfamiliar, and I’ll explain it from your own material.',
    actions: [{ label: 'Open the lecture', do: 'lecture' }],
  })],
  [/who are you|what are you|what can you do|^help\b/i, () => ({
    text: 'I’m Ivy, your study companion. I can explain things from your notes and slides, quiz you, suggest what to review, and help you plan a session. On a hard day I’m also happy to just listen.',
    follow: ['Quiz me', 'What should I review?', 'Plan my next hour'],
  })],
  [/\b(thank|thanks|thx|ty|cheers)\b/i, () => ({ text: pick(['Anytime. I’m proud of the work you’re putting in.', 'Happy to help. Keep going, you’re doing well.']) })],
  [/^(ok|okay|cool|nice|great|got it|alright|sure)[!. ]*$/i, () => ({ text: 'Nice. Want to keep going?', follow: ['Quiz me', 'Plan my next hour'] })],
  [/how are you|how'?s it going|you ok/i, () => ({ text: 'Growing slowly, like always. How are you feeling about studying today?', follow: ["I'm a bit tired", 'Feeling good', "I'm stressed"] })],
  [/feeling good|i'?m (good|great|fine)|ready/i, () => ({
    text: 'Love that. Let’s use the energy: one focused session on your hardest topic first.',
    actions: [{ label: 'Start a focus session', do: 'focus' }],
  })],
]

/** Ivy's reply to a message. Resolves after a short pause so the typing dots can show. */
export function askIvy(text: string, ctx: ChatContext): Promise<IvyReply> {
  const reply = respond(text, ctx)
  return new Promise((res) => setTimeout(() => res(reply), 650 + Math.min(1100, reply.text.length * 6)))
}

/**
 * Spoiler lock (Section 4.6.6, FR18): while a study card's answer is still hidden, Ivy won't answer a question
 * about that card. She asks the student to try recalling first, and answers once the answer is revealed.
 */
function spoils(text: string, card: NonNullable<ChatContext['hiddenCard']>): boolean {
  const asked = new Set(terms(text))
  if (!asked.size) return false
  const about = new Set([...terms(card.question), ...terms(card.answer), ...terms(card.topic)])
  return /\b(answer|card|this one|the question)\b/i.test(text) || [...asked].some((w) => about.has(w))
}

function respond(text: string, ctx: ChatContext): IvyReply {
  const t = text.trim()
  if (ctx.hiddenCard && /\bhint\b/i.test(t) && !quiz) {
    return {
      text: ctx.hiddenCard.hint ? `Here’s a nudge for your card: ${ctx.hiddenCard.hint}` : 'Read the question again slowly and pick out its key word. What do your notes say about it?',
      actions: [{ label: 'Back to my card', do: 'review' }],
    }
  }
  if (ctx.hiddenCard && spoils(t, ctx.hiddenCard)) {
    return {
      text: pick([
        'That sounds like the card you’re on, so I’ll keep it a secret for now. Have a go at recalling it first, even a rough guess helps it stick. Reveal the answer, then ask me again and I’ll explain.',
        'Nice try! You have a card open with that answer still hidden. Give it your best recall first. Once you’ve revealed it, I’m happy to go through it with you.',
      ]),
      actions: [{ label: 'Back to my card', do: 'review' }],
      follow: ['Give me a hint', 'Plan my next hour'],
    }
  }
  // An open quiz question: check the student's attempt against the card before anything else.
  if (quiz && !/hint|answer|give up|another|next|quiz|tell me/i.test(t)) {
    const want = new Set(terms(quiz.a))
    const got = terms(t).filter((w) => want.has(w)).length
    const q = quiz; quiz = null
    const close = want.size && got / want.size >= 0.34
    return {
      text: close ? `Yes, that’s it! The card says: ${q.a}` : `Not quite. The card says: ${q.a} Worth another look later.`,
      source: `${q.topic} review card`, follow: ['Another one', 'What should I review?'],
    }
  }
  if (/explain it more|tell me more|more detail/i.test(t) && lastTopic) return fromNotes(lastTopic, true)
  for (const [re, fn] of rules) if (re.test(t)) return fn(ctx, t)
  return fromNotes(t, false)
}

let lastTopic: string | null = null

function fromNotes(q: string, more: boolean): IvyReply {
  const hits = search(q)
  if (!hits.length) {
    return {
      text: passages.length
        ? 'I couldn’t find that in your notes yet. Try asking with a key word from your notes, or upload the note under Notes & cards so I can learn it.'
        : 'I can only answer from your own notes, and you haven’t added any yet. Upload them under Notes & cards and ask me again.',
      follow: ['Quiz me', 'What should I review?'],
    }
  }
  lastTopic = q
  const best = hits[0]
  // "Explain it more" adds the next two passages that say something new.
  const extra = more ? hits.slice(1).filter((h) => !h.text.includes(best.text.slice(0, 40))).slice(0, 2) : []
  const lead = pick(['From your notes:', 'Here’s what your notes say:', 'In short:'])
  return {
    text: [`${lead} ${best.text}`, ...extra.map((h) => h.text)].join('\n\n'),
    source: [...new Set([best.source, ...extra.map((h) => h.source)])].join(' · '),
    follow: more ? ['Quiz me', 'What should I review?'] : ['Explain it more', 'Quiz me'],
  }
}

// ---------- history kept on this device ----------

const KEY = 'dearivy.chat.v1'

export function loadChat(): ChatMessage[] {
  try {
    const raw = localStorage.getItem(KEY)
    const xs = raw ? (JSON.parse(raw) as ChatMessage[]) : []
    return Array.isArray(xs) ? xs.filter((m) => m && typeof m.text === 'string' && (m.from === 'ivy' || m.from === 'me')) : []
  } catch { return [] }
}

export function saveChat(msgs: ChatMessage[]) {
  try { localStorage.setItem(KEY, JSON.stringify(msgs.slice(-120))) } catch { /* storage full: the chat still works for this visit */ }
}
