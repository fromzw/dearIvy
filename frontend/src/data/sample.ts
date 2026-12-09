// Sample data for the screens other than the Focus note (Figures 4.3 to 4.13).
// Shapes follow the ERD; every number here is illustrative until the API exists.
import type { Rating } from './mock'
import type { SupportLevel } from '../learning/engines'

export const student = { name: 'Zhen Wei', email: 'student@example.com', ageGroup: '18 to 24', joined: 'September 2026' }

/** A topic on the dashboard: its BKT mastery and support level ('new' before its first card is rated). */
export interface Topic { id: number; name: string; mastery: number; level: SupportLevel | 'new'; tier: number }

export const today = { focusMin: 75, streakDays: 5, reviewsDue: 7, cardsThisWeek: 142 }

export interface ReviewCard {
  id: number
  topic: string
  tier: number
  question: string
  answer: string
  hint?: string
}
export interface Slide { kicker: string; title: string; bullets: string[] }

export const week = {
  focusMinutes: [62, 88, 25, 130, 4, 92, 70],
  days: ['M', 'T', 'W', 'T', 'F', 'S', 'S'],
  ratings: { again: 18, hard: 13, good: 79, easy: 32 } as Record<Rating, number>,
  resets: 3,
  pomodoros: 19,
}

export const focusSounds = [
  { id: 'lofi', name: 'Lo-fi study', kind: 'Lo-fi · 76 bpm', tint: ['#7fb59a', '#25382f'] },
  { id: 'rnb', name: 'Late-night R&B', kind: 'R&B · 68 bpm', tint: ['#c78bd6', '#33224a'] },
  { id: 'boombap', name: 'Boom-bap focus', kind: 'Rap beat · 88 bpm', tint: ['#e0a96d', '#3d2a1c'] },
  { id: 'office', name: 'Corner office', kind: 'Bluesy hip-hop · 104 bpm', tint: ['#7fa7d9', '#1f2d47'] },
  { id: 'trap', name: 'Chill trap', kind: 'Trap · 140 bpm', tint: ['#ef8fa6', '#3e1d2c'] },
  { id: 'jazzhop', name: 'Jazz-hop café', kind: 'Jazz-hop · 84 bpm', tint: ['#d8c37a', '#3a3320'] },
  { id: 'piano', name: 'Soft piano', kind: 'Piano · calm', tint: ['#a7b3d4', '#2f3450'] },
  { id: 'deep', name: 'Deep focus', kind: 'Ambient pads · 60 bpm', tint: ['#7fd0c4', '#183a38'] },
  { id: 'neosoul', name: 'Neo-soul keys', kind: 'Neo-soul · 82 bpm', tint: ['#d6a07f', '#3a2618'] },
  { id: 'gfunk', name: 'West-coast cruise', kind: 'G-funk rap beat · 92 bpm', tint: ['#f2c46b', '#3b2a12'] },
  { id: 'citypop', name: 'City pop evening', kind: 'City pop · 104 bpm', tint: ['#f59ad8', '#3a1d38'] },
  { id: 'synthwave', name: 'Night drive', kind: 'Synthwave · 96 bpm', tint: ['#b08cff', '#1d1a44'] },
  { id: 'chillwave', name: 'Hazy chillwave', kind: 'Chillwave · 84 bpm', tint: ['#8fd0ff', '#1b2f45'] },
  { id: 'bossa', name: 'Bossa study', kind: 'Bossa nova · 120 bpm', tint: ['#b5d98a', '#23361a'] },
  { id: 'guitar', name: 'Acoustic morning', kind: 'Fingerpicked guitar · calm', tint: ['#e8c9a0', '#3a2d1f'] },
  { id: 'strings', name: 'Quiet strings', kind: 'Strings and piano · 60 bpm', tint: ['#c7d3e8', '#262d3d'] },
] as const

export const ivyQuotes = [
  'Small roots, watered daily, become strong vines.',
  'Little by little, the ivy reaches the top.',
  'One focused session today is a stronger root tomorrow.',
  'You do not have to know it yet. You only have to keep going.',
  'Rest is part of growing, too.',
  'Progress hides in the pages you almost skipped.',
  'Start messy. Clarity grows while you work.',
  'Twenty-five minutes is small enough to begin and big enough to matter.',
  'Every card you get wrong is one you will remember better.',
  'Be the student your future self thanks.',
  'Confusion is just understanding that hasn’t finished loading.',
  'Your pace is still progress.',
  'Show up for the next ten minutes. That is the whole plan.',
  'Hard topics bend for people who keep returning to them.',
  'Today’s effort is tomorrow’s easy question.',
  'You have finished hard things before. This is one more.',
  'Climb one leaf at a time.',
  'Focus is a muscle. Every session makes it stronger.',
]
