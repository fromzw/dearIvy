// Sample data for the screens other than the Focus note (Figures 4.3 to 4.13).
// Shapes follow the ERD; every number here is illustrative until the API exists.
import type { Rating } from './mock'
import type { SupportLevel } from './mockApi'

export const student = { name: 'Zhen Wei', email: 'student@example.com', ageGroup: '18 to 24', joined: 'September 2026' }

export interface Topic { id: number; name: string; mastery: number; level: SupportLevel }
export const topics: Topic[] = [
  { id: 1, name: 'Data Structures', mastery: 0.96, level: 'mastered' },
  { id: 2, name: 'Database Normalisation', mastery: 0.68, level: 'progressing' },
  { id: 3, name: 'Biology', mastery: 0.3, level: 'progressing' },
  { id: 4, name: 'Networking Basics', mastery: 0.34, level: 'struggling' },
  { id: 5, name: 'Statistics', mastery: 0.22, level: 'struggling' },
]

export const today = { focusMin: 75, streakDays: 5, reviewsDue: 7, cardsThisWeek: 142 }

export type NoteStatus = 'ready' | 'splitting' | 'making' | 'failed'
export interface NoteRow {
  id: number
  title: string
  subChapters: number
  cards: number
  status: NoteStatus
  reported: number
  parts: { title: string; cards: number; read: number }[]
}
export const notes: NoteRow[] = [
  { id: 1, title: 'Biology – Cell Respiration', subChapters: 2, cards: 3, status: 'ready', reported: 0,
    parts: [{ title: '2.1 Glycolysis', cards: 3, read: 0.4 }, { title: '2.2 The Krebs Cycle', cards: 0, read: 0 }] },
  { id: 2, title: 'Database Systems – Lecture 5', subChapters: 5, cards: 42, status: 'ready', reported: 0,
    parts: [
      { title: '5.1 Functional dependencies', cards: 9, read: 1 },
      { title: '5.2 First and Second Normal Form', cards: 8, read: 1 },
      { title: '5.3 Third Normal Form', cards: 9, read: 0.6 },
      { title: '5.4 Boyce–Codd Normal Form', cards: 8, read: 0 },
      { title: '5.5 Denormalisation', cards: 8, read: 0 },
    ] },
  { id: 3, title: 'Operating Systems – Memory', subChapters: 7, cards: 58, status: 'ready', reported: 0, parts: [] },
  { id: 4, title: 'Statistics – Hypothesis tests', subChapters: 4, cards: 0, status: 'making', reported: 0, parts: [] },
  { id: 5, title: 'Networking – TCP/IP', subChapters: 6, cards: 51, status: 'ready', reported: 2, parts: [] },
]

export interface ReviewCard {
  id: number
  topic: string
  tier: number
  question: string
  answer: string
  intervals: Record<Rating, string>
}
export const reviewQueue: ReviewCard[] = [
  { id: 1, topic: 'Database Normalisation', tier: 1, question: 'What does it mean for a table to be in First Normal Form?',
    answer: 'Every column holds a single, atomic value and there are no repeating groups.', intervals: { again: '<1 day', hard: '2 days', good: '4 days', easy: '9 days' } },
  { id: 2, topic: 'Networking Basics', tier: 1, question: 'Which layer of the TCP/IP model does IP belong to?',
    answer: 'The Internet (network) layer.', intervals: { again: '<1 day', hard: '1 day', good: '3 days', easy: '7 days' } },
  { id: 3, topic: 'Database Normalisation', tier: 2, question: 'Why must transitive dependencies be removed to reach 3NF?',
    answer: 'Because a non-key attribute would depend on another non-key attribute, so the same fact is stored many times and updates can become inconsistent.',
    intervals: { again: '<1 day', hard: '2 days', good: '5 days', easy: '11 days' } },
  { id: 4, topic: 'Biology', tier: 1, question: 'Where in the cell does glycolysis take place?',
    answer: 'In the cytoplasm.', intervals: { again: '<1 day', hard: '2 days', good: '3 days', easy: '8 days' } },
  { id: 5, topic: 'Statistics', tier: 2, question: 'What does a p-value of 0.03 tell you?',
    answer: 'If the null hypothesis were true, a result at least this extreme would occur about 3% of the time.', intervals: { again: '<1 day', hard: '1 day', good: '2 days', easy: '6 days' } },
  { id: 6, topic: 'Data Structures', tier: 4, question: 'Why is a hash table lookup O(1) on average but O(n) in the worst case?',
    answer: 'On average keys spread evenly across buckets, but if many keys collide into one bucket the lookup has to scan all of them.',
    intervals: { again: '<1 day', hard: '6 days', good: '18 days', easy: '41 days' } },
  { id: 7, topic: 'Networking Basics', tier: 2, question: 'Why does TCP use a three-way handshake?',
    answer: 'So both sides agree on starting sequence numbers and confirm that each can send and receive before data flows.',
    intervals: { again: '<1 day', hard: '1 day', good: '3 days', easy: '7 days' } },
]

export interface Slide { kicker: string; title: string; bullets: string[] }
export const lecture = {
  course: 'Database Systems',
  title: 'Lecture 5',
  total: 28,
  start: 11, // index into slides shown as slide 12
  slides: [
    { kicker: 'Normalisation', title: 'Second Normal Form (2NF)',
      bullets: ['A table is in 2NF when it is in 1NF and has no partial dependency.', 'Every non-key attribute must depend on the whole of a composite key.', 'Fix it by moving attributes that depend on part of the key into their own table.'] },
    { kicker: 'Normalisation', title: 'Third Normal Form (3NF)',
      bullets: ['A table is in 3NF when it is already in 2NF and has no transitive dependency.', 'Every non-key attribute must depend on the candidate key, the whole key and nothing but the key.', 'Fix it by moving the dependent attributes into a new table.'] },
    { kicker: 'Normalisation', title: 'Boyce–Codd Normal Form',
      bullets: ['BCNF is a stricter version of 3NF.', 'For every functional dependency X → Y, X must be a superkey.', 'Most tables in 3NF are also in BCNF, but overlapping candidate keys can break it.'] },
  ] as Slide[],
}

// Explanations generated from the student's own slides (Section 4.6.9). Keys are lower-case terms.
export const glossary: Record<string, { text: string; source: string }> = {
  'transitive dependency': { text: 'When a non-key attribute depends on another non-key attribute instead of directly on the key, e.g. StudentID → CourseID → CourseName.', source: 'Lecture 5, slide 12' },
  'candidate key': { text: 'A minimal set of attributes that uniquely identifies each row. A table can have several; one is chosen as the primary key.', source: 'Lecture 5, slide 4' },
  'partial dependency': { text: 'When a non-key attribute depends on only part of a composite key rather than the whole key.', source: 'Lecture 5, slide 11' },
  'functional dependency': { text: 'X → Y means that each value of X is linked to exactly one value of Y.', source: 'Lecture 5, slide 3' },
  'superkey': { text: 'Any set of attributes that uniquely identifies a row. A candidate key is a superkey with nothing extra.', source: 'Lecture 5, slide 4' },
  '1nf': { text: 'First Normal Form: every column holds one atomic value and there are no repeating groups.', source: 'Lecture 5, slide 8' },
  '2nf': { text: 'Second Normal Form: in 1NF and no partial dependencies on a composite key.', source: 'Lecture 5, slide 11' },
}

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
