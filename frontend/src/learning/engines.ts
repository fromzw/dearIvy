// The adaptive engines of Chapter 4.8, for the app: FSRS scheduling (4.8.3), Bayesian Knowledge
// Tracing (4.8.4), support levels and difficulty tiers (4.8.5), the review queue (4.8.6) and
// card selection after a sub-chapter (4.8.2). Pure functions with no storage, so each rule can be
// tested with fixed inputs (NFR6) and every parameter is in one place (NFR9).

export type Rating = 'again' | 'hard' | 'good' | 'easy'
export type SupportLevel = 'struggling' | 'progressing' | 'mastered'

const DAY = 86_400_000

// ---------- Table 4.13: one rating drives both FSRS and BKT (worked out from the marked typed answer) ----------

export const GRADE: Record<Rating, 1 | 2 | 3 | 4> = { again: 1, hard: 2, good: 3, easy: 4 }
/** Again is an incorrect observation for BKT; Hard, Good and Easy are correct. */
export const isCorrect = (r: Rating) => r !== 'again'

// ---------- 4.8.3 FSRS-4.5 ----------

export const FSRS = {
  // FSRS-4.5 default weights w0 to w16 (Open Spaced Repetition). Replace with optimised ones in Sprint 6.
  w: [0.4872, 1.4003, 3.7145, 13.8206, 5.1618, 1.2298, 0.8975, 0.031, 1.6474, 0.1367, 1.0461, 2.1072, 0.0793, 0.3246, 1.587, 0.2272, 2.8755],
  retention: 0.9,
  maxIntervalDays: 36500,
}

export interface Memory {
  difficulty: number // D, 1 to 10
  stability: number // S, days until recall falls to 90%
  lastReview: number // ms since epoch
  due: number // ms since epoch
  reps: number
  lapses: number
}

const clampD = (d: number) => Math.min(10, Math.max(1, d))

/** R(t, S) = (1 + 19/81 · t / S)^−0.5 */
export function retrievability(m: Memory | null, at: number): number {
  if (!m) return 0
  const t = Math.max(0, (at - m.lastReview) / DAY)
  return Math.pow(1 + (19 / 81) * t / m.stability, -0.5)
}

/** I(r, S) = 81/19 · S · (r^−2 − 1), rounded to whole days with a minimum of one day. */
export function intervalDays(stability: number, r = FSRS.retention): number {
  const raw = (81 / 19) * stability * (Math.pow(r, -2) - 1)
  return Math.min(FSRS.maxIntervalDays, Math.max(1, Math.round(raw)))
}

const initD = (g: number) => clampD(FSRS.w[4] - (g - 3) * FSRS.w[5])

/** The card's memory after one rating at time `at`. A new card (null) starts from S0(G) and D0(G). */
export function schedule(m: Memory | null, rating: Rating, at: number): Memory {
  const w = FSRS.w
  const g = GRADE[rating]
  let difficulty: number
  let stability: number
  if (!m) {
    difficulty = initD(g)
    stability = w[g - 1]
  } else {
    const d = m.difficulty
    const s = m.stability
    const r = retrievability(m, at)
    // D′ = w7 · D0(3) + (1 − w7) · (D − w6 · (G − 3))
    difficulty = clampD(w[7] * initD(3) + (1 - w[7]) * (d - w[6] * (g - 3)))
    if (g === 1) {
      // S′ = w11 · D^−w12 · ((S + 1)^w13 − 1) · exp(w14 · (1 − R))
      stability = w[11] * Math.pow(d, -w[12]) * (Math.pow(s + 1, w[13]) - 1) * Math.exp(w[14] * (1 - r))
    } else {
      const h = g === 2 ? w[15] : g === 4 ? w[16] : 1
      // S′ = S · (1 + exp(w8) · (11 − D) · S^−w9 · (exp(w10 · (1 − R)) − 1) · h)
      stability = s * (1 + Math.exp(w[8]) * (11 - d) * Math.pow(s, -w[9]) * (Math.exp(w[10] * (1 - r)) - 1) * h)
    }
  }
  stability = Math.max(0.1, stability)
  return {
    difficulty, stability, lastReview: at, due: at + intervalDays(stability) * DAY,
    reps: (m?.reps ?? 0) + 1, lapses: (m?.lapses ?? 0) + (m && g === 1 ? 1 : 0),
  }
}

/** The interval each button would give, shown under Again, Hard, Good and Easy. */
export function previewIntervals(m: Memory | null, at: number): Record<Rating, number> {
  const out = {} as Record<Rating, number>
  for (const r of Object.keys(GRADE) as Rating[]) out[r] = Math.round((schedule(m, r, at).due - at) / DAY)
  return out
}

export const dayLabel = (d: number) => (d === 1 ? '1 day' : d < 31 ? `${d} days` : d < 365 ? `${Math.round(d / 30)} mo` : `${(d / 365).toFixed(1)} yr`)

// ---------- 4.8.4 Bayesian Knowledge Tracing (Table 4.14) ----------

export const BKT = { pL0: 0.3, pT: 0.15, pG: 0.2, pS: 0.1, floor: 0.001, ceil: 0.999 }

/** P(L | observation), before the learning transition. */
export function posterior(pL: number, correct: boolean): number {
  const { pS, pG } = BKT
  return correct
    ? (pL * (1 - pS)) / (pL * (1 - pS) + (1 - pL) * pG)
    : (pL * pS) / (pL * pS + (1 - pL) * (1 - pG))
}

/** Mastery after one rating: posterior, then P(Ln+1) = P(L|obs) + (1 − P(L|obs)) · P(T), clamped to 0.001–0.999. */
export function updateMastery(pL: number, rating: Rating): number {
  const post = posterior(pL, isCorrect(rating))
  return Math.min(BKT.ceil, Math.max(BKT.floor, post + (1 - post) * BKT.pT))
}

// ---------- 4.8.5 Support levels and difficulty tiers (Tables 3.8 and 4.15) ----------

export const SUPPORT = { strugglingBelow: 0.4, masteredAt: 0.95, againWindow: 3, againTrigger: 2, minTier: 1, maxTier: 5, tierCooldown: 3 }

/** recent: the topic's ratings, oldest first. Struggling: mastery < 40% or Again on 2 of the last 3. */
export function classify(mastery: number, recent: Rating[]): SupportLevel {
  const agains = recent.slice(-SUPPORT.againWindow).filter((r) => r === 'again').length
  if (mastery < SUPPORT.strugglingBelow || agains >= SUPPORT.againTrigger) return 'struggling'
  if (mastery >= SUPPORT.masteredAt) return 'mastered'
  return 'progressing'
}

export interface TierState { tier: number; sinceChange: number }

/** Called once per rating. Struggling −1 (min 1), Mastered +1 (max 5), at most once every three ratings. */
export function nextTier(s: TierState, level: SupportLevel): TierState {
  const count = s.sinceChange + 1
  const delta = level === 'struggling' ? -1 : level === 'mastered' ? 1 : 0
  if (!delta || count < SUPPORT.tierCooldown) return { tier: s.tier, sinceChange: count }
  const tier = Math.min(SUPPORT.maxTier, Math.max(SUPPORT.minTier, s.tier + delta))
  return tier === s.tier ? { tier, sinceChange: count } : { tier, sinceChange: 0 }
}

// ---------- 4.8.2 Card selection after a sub-chapter ----------

export const CARDS = { perPopup: 3, extraWhenStruggling: 1 }

/**
 * Cards at the active tier, unseen ones first; if there aren't enough, the nearest lower tier, then the
 * nearest higher one. Three cards, or four for a Struggling topic.
 */
export function selectCards<C extends { id: number; tier: number }>(cards: C[], tier: number, level: SupportLevel, seen: (id: number) => boolean): C[] {
  const n = CARDS.perPopup + (level === 'struggling' ? CARDS.extraWhenStruggling : 0)
  // Distance order: same tier, then tier−1, tier−2 …, then tier+1, tier+2 …
  const rank = (t: number) => (t === tier ? 0 : t < tier ? tier - t : 10 + (t - tier))
  return [...cards]
    .sort((a, b) => rank(a.tier) - rank(b.tier) || Number(seen(a.id)) - Number(seen(b.id)) || a.id - b.id)
    .slice(0, n)
}

// ---------- 4.8.6 Review queue ----------

export const QUEUE = { strugglingBonus: 0.2, dailyTarget: 50 }

export interface QueueItem { id: number; memory: Memory; struggling: boolean }

export const priority = (q: QueueItem, at: number) => (1 - retrievability(q.memory, at)) + (q.struggling ? QUEUE.strugglingBonus : 0)

/** Cards due today or earlier, most at risk first (1 − R, plus 0.2 for a Struggling topic), capped at the daily target. */
export function buildQueue<Q extends QueueItem>(items: Q[], at: number, target = QUEUE.dailyTarget): Q[] {
  const endOfToday = new Date(at).setHours(23, 59, 59, 999)
  return items
    .filter((q) => q.memory.due <= endOfToday)
    .map((q) => ({ q, p: priority(q, at) }))
    .sort((a, b) => b.p - a.p || a.q.memory.due - b.q.memory.due || a.q.id - b.q.id)
    .slice(0, target)
    .map((x) => x.q)
}
