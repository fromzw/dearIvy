// The learner model of one student: each topic's BKT mastery, support level and difficulty tier
// (TOPIC_MASTERY), each card's FSRS memory (CARD_SCHEDULING_STATE) and the review log (REVIEW_LOG).
// Every rating goes through rate(), which updates all of them together (Section 4.6.4). The model is
// kept in this browser's local storage, one per account (or one for guests), and a logged-in student's
// model is also kept with their account online (learnerSync.ts), so it is the same on every device.
// mergeLearner() joins two copies that changed apart, for instance on two devices used offline.
import { useSyncExternalStore } from 'react'
import {
  BKT, buildQueue, classify, QUEUE, dayLabel, nextTier, previewIntervals, schedule, updateMastery, type Memory, type Rating, type SupportLevel,
} from './engines.ts'

export type { Rating, SupportLevel } from './engines.ts'

export interface TopicModel {
  mastery: number
  recent: Rating[] // the last few ratings of the topic, oldest first
  level: SupportLevel | null // null until the first card of the topic is rated
  tier: number
  sinceChange: number // ratings since the tier last changed
  ratings: number
  masteredAt: string | null // when the topic first reached Mastered
}

export interface CardModel { topic: string; memory: Memory }

export type Source = 'popup' | 'review'
export interface LogEntry {
  card: number
  topic: string
  rating: Rating
  source: Source
  at: number
  revealMs: number | null // time from showing the question to submitting the typed answer
  mastery: number // topic mastery after this rating
  // How the typed answer was marked: its score (0 to 1), what the student wrote (shortened) and which grader marked it.
  score?: number
  answer?: string
  by?: Grader
}
export type Grader = 'model' | 'words'
/** The system's mark of a typed answer, kept with the rating it produced. */
export interface Mark { score: number; answer: string; by: Grader }
const MAX_ANSWER = 160
/** A support action Ivy recommended, and whether the student took it (Section 4.8.5). */
export interface SupportEntry { topic: string; action: 'extra-pomodoro' | 'reread'; accepted: boolean; at: number }

interface State {
  v: 1
  topics: Record<string, TopicModel>
  cards: Record<string, CardModel>
  shown: number[] // sub-chapters whose study cards have been shown (CardShown)
  log: LogEntry[]
  support: SupportEntry[]
  resets?: Record<string, number> // when each topic was last reset (ms), so a merge doesn't bring old ratings back
  resetAll?: number // when every topic was last reset
  focus?: FocusEntry[] // finished focus intervals (FOCUS_SESSION), for the dashboard and weekly report
  interrupted?: number[] // when a focus interval was reset by leaving DearIvy or the phone's timer
  cycles?: number[] // when each full focus cycle (every focus interval up to the long break) was finished, for the study streak
  reading?: Record<string, number> // seconds spent reading each sub-chapter (NOTE_PROGRESS), by sub-chapter id
}
/**
 * A finished focus interval (POMODORO_LOG): when it ended (ms), its length in minutes, and the note and
 * sub-chapter open during it (the note's num and the sub-chapter's id), when one was.
 */
export interface FocusEntry { at: number; min: number; note?: number; part?: number }
export type LearnerState = State

const KEY = 'dearivy.learner.v1.'
const MAX_LOG = 5000
const empty = (): State => ({ v: 1, topics: {}, cards: {}, shown: [], log: [], support: [] })

const GUEST = 'guest'
let owner = GUEST
let state: State = load(owner)
const listeners = new Set<() => void>()
const changeListeners = new Set<(owner: string) => void>()
/** Calls back after every change the student makes (a rating, a reset), for keeping the model online. */
export function onLearnerChange(cb: (owner: string) => void) {
  changeListeners.add(cb)
  return () => changeListeners.delete(cb)
}
export const learnerOwner = () => owner
const isEmpty = (s: State) => !s.log.length && !Object.keys(s.topics).length && !s.shown.length && !s.support.length

function load(id: string): State {
  try {
    const s = JSON.parse(localStorage.getItem(KEY + id) ?? 'null') as State | null
    return s?.v === 1 ? { ...empty(), ...s } : empty()
  } catch { return empty() }
}
function save(id: string, s: State) {
  try { localStorage.setItem(KEY + id, JSON.stringify(s)) } catch { /* storage full: keep it for this visit */ }
}
function commit(next: State) {
  state = next
  save(owner, state)
  listeners.forEach((l) => l())
  changeListeners.forEach((l) => l(owner))
}

/** The model saved on this device for an account (or the guest). */
export const loadLearner = (id: string): State => (id === owner ? state : load(id))

/** Puts in a copy of an account's model that came from elsewhere (the server, or a merge), without counting it as a new change. */
export function replaceLearner(id: string, next: State) {
  save(id, next)
  if (id !== owner) return
  state = next
  listeners.forEach((l) => l())
}

/** Switches to the signed-in student's model (or the guest one). */
export function setLearnerOwner(id: string) {
  if (id === owner) return
  const from = owner
  owner = id
  state = load(id)
  // What a student did while looking around as a guest joins the account they then log in to.
  if (from === GUEST && id !== GUEST) {
    const guest = load(GUEST)
    if (!isEmpty(guest)) {
      try { localStorage.removeItem(KEY + GUEST) } catch { /* nothing stored */ }
      commit(mergeLearner(state, guest))
      return
    }
  }
  listeners.forEach((l) => l())
}

export function useLearner(): State {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l) }, () => state)
}
export const learnerNow = () => state

export const newTopic = (): TopicModel => ({ mastery: BKT.pL0, recent: [], level: null, tier: 1, sinceChange: 0, ratings: 0, masteredAt: null })
export const topicOf = (s: State, name: string): TopicModel => s.topics[name] ?? newTopic()
export const memoryOf = (s: State, card: number): Memory | null => s.cards[card]?.memory ?? null

/** The interval under each rating button, from the card's current memory. */
export function intervalLabels(s: State, card: number, at = Date.now()): Record<Rating, string> {
  const days = previewIntervals(memoryOf(s, card), at)
  return { again: dayLabel(days.again), hard: dayLabel(days.hard), good: dayLabel(days.good), easy: dayLabel(days.easy) }
}

export interface RateResult {
  mastery: number
  level: SupportLevel
  tier: number
  tierChange: -1 | 0 | 1
  firstMastered: boolean
  nextDays: number
}

/**
 * One rating (Figure 4.17), worked out by the system from the student's typed answer: the card's FSRS memory, the topic's BKT mastery, its support level
 * and tier, and the review log, saved together.
 */
export function rate(card: { id: number; topic: string }, rating: Rating, source: Source, revealMs: number | null = null, at = Date.now(), mark?: Mark): RateResult {
  const s = state
  const t = topicOf(s, card.topic)
  const memory = schedule(memoryOf(s, card.id), rating, at)
  const mastery = updateMastery(t.mastery, rating)
  const recent = [...t.recent, rating].slice(-10)
  const level = classify(mastery, recent)
  const tier = nextTier({ tier: t.tier, sinceChange: t.sinceChange }, level)
  const firstMastered = level === 'mastered' && !t.masteredAt
  const topic: TopicModel = {
    mastery, recent, level, tier: tier.tier, sinceChange: tier.sinceChange, ratings: t.ratings + 1,
    masteredAt: t.masteredAt ?? (level === 'mastered' ? new Date(at).toISOString() : null),
  }
  const entry: LogEntry = {
    card: card.id, topic: card.topic, rating, source, at, revealMs, mastery,
    ...(mark ? { score: Math.round(mark.score * 100) / 100, answer: mark.answer.trim().slice(0, MAX_ANSWER), by: mark.by } : {}),
  }
  commit({
    ...s,
    topics: { ...s.topics, [card.topic]: topic },
    cards: { ...s.cards, [card.id]: { topic: card.topic, memory } },
    log: [...s.log, entry].slice(-MAX_LOG),
  })
  return {
    mastery, level, tier: topic.tier, tierChange: Math.sign(topic.tier - t.tier) as -1 | 0 | 1, firstMastered,
    nextDays: Math.round((memory.due - at) / 86_400_000),
  }
}
export const wasShown = (s: State, sub: number) => s.shown.includes(sub)
export function markShown(sub: number) {
  if (!state.shown.includes(sub)) commit({ ...state, shown: [...state.shown, sub] })
}

const MAX_FOCUS = 5000
/** Records a finished focus interval, with the note and sub-chapter it was spent on. */
export function logFocus(min: number, at = Date.now(), where?: { note: number; part: number }) {
  commit({ ...state, focus: [...(state.focus ?? []), { at, min, ...where }].slice(-MAX_FOCUS) })
}

/** Records a full focus cycle: the last focus interval before the long break has just finished. */
export function logCycle(at = Date.now()) {
  commit({ ...state, cycles: [...(state.cycles ?? []), at].slice(-MAX_FOCUS) })
}
/**
 * The study streak shown in Focus mode: days in a row on which at least one full focus cycle was finished,
 * up to today (or yesterday, if today has none yet), so only real study counts.
 */
export function studyStreak(s: State, at = Date.now()): number {
  const days = new Set((s.cycles ?? []).map((t) => new Date(t).toDateString()))
  const d = new Date(new Date(at).setHours(0, 0, 0, 0))
  if (!days.has(d.toDateString())) d.setDate(d.getDate() - 1)
  let n = 0
  while (days.has(d.toDateString())) { n++; d.setDate(d.getDate() - 1) }
  return n
}

/** Adds reading time (seconds, by sub-chapter id). Negative amounts take back time from a focus interval that was reset. */
export function addReading(secs: Record<number, number>) {
  const reading = { ...state.reading }
  let changed = false
  for (const [id, n] of Object.entries(secs)) {
    if (!n) continue
    reading[id] = Math.max(0, Math.round((reading[id] ?? 0) + n))
    changed = true
  }
  if (changed) commit({ ...state, reading })
}
export const readingOf = (s: State, sub: number) => s.reading?.[sub] ?? 0

/** Study time on one note: seconds read, and finished focus intervals spent on it (O2). */
export function noteStudy(s: State, num: number, subIds: number[]): { readSecs: number; pomodoros: number; focusMin: number } {
  const focus = (s.focus ?? []).filter((f) => f.note === num)
  return {
    readSecs: subIds.reduce((n, id) => n + readingOf(s, id), 0),
    pomodoros: focus.length,
    focusMin: focus.reduce((n, f) => n + f.min, 0),
  }
}
/** Records a focus interval that was reset because the student left DearIvy or the phone's timer. */
export function logInterrupted(at = Date.now()) {
  commit({ ...state, interrupted: [...(state.interrupted ?? []), at].slice(-MAX_FOCUS) })
}

export function noteSupport(topic: string, action: SupportEntry['action'], accepted: boolean) {
  commit({ ...state, support: [...state.support, { topic, action, accepted, at: Date.now() }].slice(-1000) })
}

/**
 * Topic reset (Section 4.6.7): mastery back to P(L0), tier 1, the cards' FSRS memory back to new,
 * the card-shown flags cleared and the topic's review logs removed. No topics given resets them all.
 * subsOf maps a topic to its sub-chapter ids, so their study cards appear again.
 */
export function resetTopics(topics?: string[], subsOf: (topic: string) => number[] = () => [], at = Date.now()) {
  // Focus time is a record of study, not learning progress, so a reset keeps it.
  if (!topics) return commit({ ...empty(), support: state.support, focus: state.focus, interrupted: state.interrupted, cycles: state.cycles, reading: state.reading, resetAll: at })
  const drop = new Set(topics)
  const subs = new Set(topics.flatMap(subsOf))
  commit({
    ...state,
    topics: Object.fromEntries(Object.entries(state.topics).filter(([k]) => !drop.has(k))),
    cards: Object.fromEntries(Object.entries(state.cards).filter(([, c]) => !drop.has(c.topic))),
    shown: state.shown.filter((id) => !subs.has(id)),
    log: state.log.filter((e) => !drop.has(e.topic)),
    resets: { ...state.resets, ...Object.fromEntries(topics.map((t) => [t, at])) },
  })
}

// ---------- joining two copies ----------

function unionBy<T>(xs: T[], key: (x: T) => string, time: (x: T) => number): T[] {
  const seen = new Set<string>()
  return xs.filter((x) => { const k = key(x); if (seen.has(k)) return false; seen.add(k); return true }).sort((x, y) => time(x) - time(y))
}

/** A topic's model worked out again from its ratings, oldest first, as rate() would have made it. */
function replayTopic(entries: LogEntry[]): TopicModel {
  let t = newTopic()
  for (const e of entries) {
    const mastery = updateMastery(t.mastery, e.rating)
    const recent = [...t.recent, e.rating].slice(-10)
    const level = classify(mastery, recent)
    const tier = nextTier({ tier: t.tier, sinceChange: t.sinceChange }, level)
    t = { mastery, recent, level, tier: tier.tier, sinceChange: tier.sinceChange, ratings: t.ratings + 1,
      masteredAt: t.masteredAt ?? (level === 'mastered' ? new Date(e.at).toISOString() : null) }
  }
  return t
}

/**
 * Joins two copies of one student's model that changed apart (two devices, or a guest visit and the
 * account). The review log is the union of both; a topic or card changed on only one side keeps that
 * side's state, and one changed on both is worked out again from the joined log, so no rating is lost.
 * Resets are kept: ratings from before a topic's reset don't come back.
 */
export function mergeLearner(a: State, b: State): State {
  const resetAll = Math.max(a.resetAll ?? 0, b.resetAll ?? 0) || undefined
  const resets: Record<string, number> = { ...a.resets }
  for (const [k, v] of Object.entries(b.resets ?? {})) resets[k] = Math.max(resets[k] ?? 0, v)
  const cutoff = (topic: string) => Math.max(resetAll ?? 0, resets[topic] ?? 0)
  const alive = (e: { topic: string; at: number }) => e.at > cutoff(e.topic)

  const seen = new Set<string>()
  const log = [...a.log, ...b.log].filter((e) => {
    const k = `${e.card}|${e.at}|${e.rating}|${e.source}`
    if (seen.has(k) || !alive(e)) return false
    seen.add(k)
    return true
  }).sort((x, y) => x.at - y.at)
  const complete = log.length <= MAX_LOG // the whole history is there, so replaying it is exact
  const lastAt = (s: State, pick: (e: LogEntry) => boolean) => s.log.reduce((m, e) => (pick(e) && alive(e) ? Math.max(m, e.at) : m), 0)

  const topics: Record<string, TopicModel> = {}
  for (const name of new Set([...Object.keys(a.topics), ...Object.keys(b.topics)])) {
    const ta = lastAt(a, (e) => e.topic === name), tb = lastAt(b, (e) => e.topic === name)
    // A side's topic counts unless it was reset after that side last rated it.
    const inA = Boolean(a.topics[name]) && (ta > 0 || cutoff(name) === 0)
    const inB = Boolean(b.topics[name]) && (tb > 0 || cutoff(name) === 0)
    if (!inA && !inB) continue
    if (inA && inB && ta !== tb && complete) topics[name] = replayTopic(log.filter((e) => e.topic === name))
    else topics[name] = (inA && inB ? (tb > ta ? b : a) : inA ? a : b).topics[name]
  }

  const cards: Record<string, CardModel> = {}
  for (const id of new Set([...Object.keys(a.cards), ...Object.keys(b.cards)])) {
    const ca = a.cards[id], cb = b.cards[id]
    const ok = (c?: CardModel) => c && c.memory.lastReview > cutoff(c.topic)
    const pa = ok(ca) ? ca : undefined, pb = ok(cb) ? cb : undefined
    if (!pa && !pb) continue
    if (pa && pb && pa.memory.lastReview !== pb.memory.lastReview && complete) {
      let memory: Memory | null = null
      for (const e of log) if (String(e.card) === id) memory = schedule(memory, e.rating, e.at)
      cards[id] = memory ? { topic: pa.topic, memory } : (pb.memory.lastReview > pa.memory.lastReview ? pb : pa)
    } else cards[id] = pa && pb ? (pb.memory.lastReview > pa.memory.lastReview ? pb : pa) : (pa ?? pb)!
  }

  const sup = new Set<string>()
  const support = [...a.support, ...b.support].filter((x) => {
    const k = `${x.at}|${x.topic}|${x.action}`
    if (sup.has(k)) return false
    sup.add(k)
    return true
  }).sort((x, y) => x.at - y.at).slice(-1000)

  return {
    v: 1, topics, cards, log: log.slice(-MAX_LOG), support,
    shown: [...new Set([...a.shown, ...b.shown])],
    ...(a.focus?.length || b.focus?.length ? { focus: unionBy([...(a.focus ?? []), ...(b.focus ?? [])], (f) => `${f.at}|${f.min}`, (f) => f.at).slice(-MAX_FOCUS) } : {}),
    ...(a.interrupted?.length || b.interrupted?.length ? { interrupted: [...new Set([...(a.interrupted ?? []), ...(b.interrupted ?? [])])].sort((x, y) => x - y).slice(-MAX_FOCUS) } : {}),
    ...(a.cycles?.length || b.cycles?.length ? { cycles: [...new Set([...(a.cycles ?? []), ...(b.cycles ?? [])])].sort((x, y) => x - y).slice(-MAX_FOCUS) } : {}),
    ...(a.reading || b.reading ? { reading: mergeReading(a.reading ?? {}, b.reading ?? {}) } : {}),
    ...(Object.keys(resets).length ? { resets } : {}),
    ...(resetAll ? { resetAll } : {}),
  }
}

// Each side's count only grows (apart from a reset interval taking time back), so the larger one is kept.
function mergeReading(a: Record<string, number>, b: Record<string, number>) {
  const out = { ...a }
  for (const [k, v] of Object.entries(b)) out[k] = Math.max(out[k] ?? 0, v)
  return out
}

// ---------- the daily review queue ----------

export interface Reviewable { id: number; topic: string }
export const NEW_PER_DAY = 20

/**
 * Today's review queue (Section 4.8.6): cards due today or earlier, most at risk first, up to the daily
 * target. Cards the student hasn't met yet follow, up to NEW_PER_DAY a day, like a new-card limit,
 * so a new student has something to review before any card is due.
 */
export function reviewQueue<C extends Reviewable>(s: State, catalog: C[], at = Date.now(), target = QUEUE.dailyTarget): C[] {
  const byId = new Map(catalog.map((c) => [c.id, c]))
  const due = buildQueue(
    catalog.filter((c) => s.cards[c.id]).map((c) => ({ id: c.id, memory: s.cards[c.id].memory, struggling: s.topics[c.topic]?.level === 'struggling' })),
    at, target,
  ).map((q) => byId.get(q.id)!)
  const today = new Date(at).setHours(0, 0, 0, 0)
  const firstSeen = new Map<number, number>()
  for (const e of s.log) if (!firstSeen.has(e.card)) firstSeen.set(e.card, e.at)
  const newToday = [...firstSeen.values()].filter((t) => t >= today).length
  // New cards count towards the daily target too.
  const fresh = catalog.filter((c) => !s.cards[c.id]).slice(0, Math.max(0, Math.min(NEW_PER_DAY - newToday, target - due.length)))
  return [...due, ...fresh]
}

// ---------- the student's week (dashboard and weekly report) ----------

const DAY = 86_400_000
const dayStart = (t: number) => new Date(t).setHours(0, 0, 0, 0)
/** Midnight on the Monday of the week holding t, in local time. */
export function weekStart(t: number): number {
  const d = new Date(dayStart(t))
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return d.getTime()
}
const dayKey = (t: number) => new Date(t).toDateString()

export interface Activity {
  focusToday: number // minutes
  focusWeek: number[] // minutes on each day of this week, Monday first
  studiedWeek: boolean[] // whether the student focused or rated a card on each day of this week
  streak: number // days in a row with some study, up to today (or yesterday, if today has none yet)
  cardsWeek: number // cards rated this week
  ratingsWeek: Record<Rating, number>
  pomodorosWeek: number
  resetsWeek: number
  focusTotal: number // minutes, ever
  sessions: number // finished focus intervals, ever
  accuracy: number | null // share of card ratings that weren't Again, ever (null before the first)
}

/** What the student did this week (Monday to Sunday) and their study streak, from the learner model. */
export function activity(s: State, at = Date.now()): Activity {
  const mon = weekStart(at), today = dayStart(at)
  const inWeek = (t: number) => t >= mon && t < mon + 7 * DAY
  const dayOf = (t: number) => Math.min(6, Math.floor((dayStart(t) - mon) / DAY + 0.5)) // + 0.5: days are 23 or 25 hours long when the clocks change
  const focusWeek = [0, 0, 0, 0, 0, 0, 0], studiedWeek = [false, false, false, false, false, false, false]
  const ratingsWeek: Record<Rating, number> = { again: 0, hard: 0, good: 0, easy: 0 }
  const studied = new Set<string>()
  let focusToday = 0, pomodorosWeek = 0, cardsWeek = 0
  for (const f of s.focus ?? []) {
    studied.add(dayKey(f.at))
    if (f.at >= today && f.at < today + DAY) focusToday += f.min
    if (inWeek(f.at)) { focusWeek[dayOf(f.at)] += f.min; studiedWeek[dayOf(f.at)] = true; pomodorosWeek++ }
  }
  for (const e of s.log) {
    studied.add(dayKey(e.at))
    if (inWeek(e.at)) { cardsWeek++; ratingsWeek[e.rating]++; studiedWeek[dayOf(e.at)] = true }
  }
  let streak = 0
  const d = new Date(today)
  if (!studied.has(d.toDateString())) d.setDate(d.getDate() - 1)
  while (studied.has(d.toDateString())) { streak++; d.setDate(d.getDate() - 1) }
  const round = (m: number) => Math.round(m * 10) / 10
  return {
    focusToday: round(focusToday), focusWeek: focusWeek.map(round), studiedWeek, streak, cardsWeek, ratingsWeek, pomodorosWeek,
    resetsWeek: (s.interrupted ?? []).filter(inWeek).length,
    focusTotal: round((s.focus ?? []).reduce((n, f) => n + f.min, 0)),
    sessions: (s.focus ?? []).length,
    accuracy: s.log.length ? s.log.filter((e) => e.rating !== 'again').length / s.log.length : null,
  }
}
