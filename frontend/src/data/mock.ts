import type { Block } from '../lib/extract'

// Shapes of notes and study cards, following the report's ERD (Figure 4.10).
export type { Rating } from '../learning/engines'

export interface StudyCard {
  id: number
  tier: 1 | 2 | 3 | 4 | 5
  question: string
  answer: string
  hint: string
}

export interface SubChapter {
  id: number
  title: string
  paragraphs: string[]
  blocks?: Block[] // the part with its subheadings, lists and pictures, for uploaded notes
  cards: StudyCard[]
}

export interface Note {
  id: number
  topic: string
  title: string
  subChapters: SubChapter[]
}

/** Stands in until the student has a note open: Focus mode then offers to upload one. */
export const noNote: Note = { id: 0, topic: '', title: '', subChapters: [] }
