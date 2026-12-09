// The learner model of one student: each topic's BKT mastery, support level and difficulty tier
// (TOPIC_MASTERY), each card's FSRS memory (CARD_SCHEDULING_STATE) and the review log (REVIEW_LOG).
// Every rating goes through rate(), which updates all of them together (Section 4.6.4). Until the
// FastAPI endpoints exist, the model is kept in this browser's local storage, one per account
// (or one for guests), like the notes library.
import { useSyncExternalStore } from 'react'
import {
  BKT, buildQueue, classify, dayLabel, nextTier, previewIntervals, schedule, updateMastery, type Memory, type Rating, type SupportLevel,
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
  revealMs: number | null // time from showing the question to pressing Show answer
  mastery: number // topic mastery after this rating
}
/** A support action Ivy recommended, and whether the student took it (Section 4.8.5). */
export interface SupportEntry { topic: string; action: 'extra-pomodoro' | 'reread'; accepted: boolean; at: number }

interface State {
  v: 1
  topics: Record<string, TopicModel>
  cards: Record<string, CardModel>
  shown: number[] // sub-chapters whose study cards have been shown (CardShown)
  log: LogEntry[]
  support: SupportEntry[]
}

const KEY = 'dearivy.learner.v1.'
const MAX_LOG = 5000
const empty = (): State => ({ v: 1, topics: {}, cards: {}, shown: [], log: [], support: [] })

let owner = 'guest'
let state: State = load(owner)
const listeners = new Set<() => void>()

function load(id: string): State {
  try {
    const s = JSON.parse(localStorage.getItem(KEY + id) ?? 'null') as State | null
    return s?.v === 1 ? { ...empty(), ...s } : empty()
  } catch { return empty() }
}
function commit(next: State) {
  state = next
  try { localStorage.setItem(KEY + owner, JSON.stringify(state)) } catch { /* storage full: keep it for this visit */ }
  listeners.forEach((l) => l())
}

/** Switches to the signed-in student's model (or the guest one). */
export function setLearnerOwner(id: string) {
  if (id === owner) return
  owner = id
  state = load(id)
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
 * One self-rating (Figure 4.17): the card's FSRS memory, the topic's BKT mastery, its support level
 * and tier, and the review log, saved together.
 */
export function rate(card: { id: number; topic: string }, rating: Rating, source: Source, revealMs: number | null = null, at = Date.now()): RateResult {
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
  const entry: LogEntry = { card: card.id, topic: card.topic, rating, source, at, revealMs, mastery }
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

export function noteSupport(topic: string, action: SupportEntry['action'], accepted: boolean) {
  commit({ ...state, support: [...state.support, { topic, action, accepted, at: Date.now() }].slice(-1000) })
}

/**
 * Topic reset (Section 4.6.7): mastery back to P(L0), tier 1, the cards' FSRS memory back to new,
 * the card-shown flags cleared and the topic's review logs removed. No topics given resets them all.
 * subsOf maps a topic to its sub-chapter ids, so their study cards appear again.
 */
export function resetTopics(topics?: string[], subsOf: (topic: string) => number[] = () => []) {
  if (!topics) return commit({ ...empty(), support: state.support })
  const drop = new Set(topics)
  const subs = new Set(topics.flatMap(subsOf))
  commit({
    ...state,
    topics: Object.fromEntries(Object.entries(state.topics).filter(([k]) => !drop.has(k))),
    cards: Object.fromEntries(Object.entries(state.cards).filter(([, c]) => !drop.has(c.topic))),
    shown: state.shown.filter((id) => !subs.has(id)),
    log: state.log.filter((e) => !drop.has(e.topic)),
  })
}

// ---------- the daily review queue ----------

export interface Reviewable { id: number; topic: string }
export const NEW_PER_DAY = 20

/**
 * Today's review queue (Section 4.8.6): cards due today or earlier, most at risk first, up to the daily
 * target. Cards the student hasn't met yet follow, up to NEW_PER_DAY a day, like a new-card limit,
 * so a new student has something to review before any card is due.
 */
export function reviewQueue<C extends Reviewable>(s: State, catalog: C[], at = Date.now()): C[] {
  const byId = new Map(catalog.map((c) => [c.id, c]))
  const due = buildQueue(
    catalog.filter((c) => s.cards[c.id]).map((c) => ({ id: c.id, memory: s.cards[c.id].memory, struggling: s.topics[c.topic]?.level === 'struggling' })),
    at,
  ).map((q) => byId.get(q.id)!)
  const today = new Date(at).setHours(0, 0, 0, 0)
  const firstSeen = new Map<number, number>()
  for (const e of s.log) if (!firstSeen.has(e.card)) firstSeen.set(e.card, e.at)
  const newToday = [...firstSeen.values()].filter((t) => t >= today).length
  const fresh = catalog.filter((c) => !s.cards[c.id]).slice(0, Math.max(0, NEW_PER_DAY - newToday))
  return [...due, ...fresh]
}

/** Ratings per button in the last seven days, for the weekly report. */
export function ratingsThisWeek(s: State, at = Date.now()): Record<Rating, number> {
  const out: Record<Rating, number> = { again: 0, hard: 0, good: 0, easy: 0 }
  for (const e of s.log) if (at - e.at < 7 * 86_400_000) out[e.rating]++
  return out
}
