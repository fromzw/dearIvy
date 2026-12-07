// Sample data until the FastAPI endpoints exist. Shapes follow the report's ERD (Figure 4.10).
export type Rating = 'again' | 'hard' | 'good' | 'easy'

export interface StudyCard {
  id: number
  tier: 1 | 2 | 3 | 4 | 5
  question: string
  answer: string
  hint: string
  // Next interval per rating, as returned by the API (the client does no FSRS maths).
  intervals: Record<Rating, string>
}

export interface SubChapter {
  id: number
  title: string
  paragraphs: string[]
  cards: StudyCard[]
}

export interface Note {
  id: number
  topic: string
  title: string
  subChapters: SubChapter[]
}

export const note: Note = {
  id: 1,
  topic: 'Biology',
  title: 'Cell Respiration',
  subChapters: [
    {
      id: 11,
      title: '2.1 Glycolysis',
      paragraphs: [
        'Glycolysis is the first stage of cellular respiration and takes place in the cytoplasm. It does not need oxygen, so it happens in both aerobic and anaerobic conditions.',
        'One molecule of glucose, which has six carbon atoms, is split into two molecules of pyruvate, each with three carbon atoms. The pathway has ten enzyme-controlled steps.',
        'The early steps use two ATP to phosphorylate glucose, which makes it more reactive. The later steps produce four ATP by substrate-level phosphorylation, giving a net gain of two ATP per glucose.',
        'Two molecules of NAD+ are also reduced to NADH. When oxygen is available, NADH carries its electrons to the electron transport chain, where much more ATP is made.',
        'If oxygen is not available, NADH is used to convert pyruvate into lactate in animals, or into ethanol and carbon dioxide in yeast, so that NAD+ is regenerated and glycolysis can continue.',
      ],
      cards: [
        {
          id: 101, tier: 1,
          question: 'Where in the cell does glycolysis take place?',
          answer: 'In the cytoplasm.',
          hint: 'It happens before the mitochondria are involved.',
          intervals: { again: '1d', hard: '2d', good: '3d', easy: '8d' },
        },
        {
          id: 102, tier: 2,
          question: 'What is the net ATP gain from glycolysis for one glucose molecule, and why is it not four?',
          answer: 'A net gain of two ATP: four are produced, but two are used up in the early steps to phosphorylate glucose.',
          hint: 'Think about the investment phase and the payoff phase.',
          intervals: { again: '1d', hard: '2d', good: '3d', easy: '8d' },
        },
        {
          id: 103, tier: 3,
          question: 'Why must NAD+ be regenerated when oxygen is not available?',
          answer: 'Glycolysis needs NAD+ to accept electrons. Without oxygen, converting pyruvate to lactate or ethanol turns NADH back into NAD+, so glycolysis can keep producing ATP.',
          hint: 'What would happen to glycolysis if all the NAD+ became NADH?',
          intervals: { again: '1d', hard: '2d', good: '3d', easy: '8d' },
        },
      ],
    },
    {
      id: 12,
      title: '2.2 The Krebs Cycle',
      paragraphs: [
        'In the mitochondrial matrix, pyruvate is converted to acetyl coenzyme A, which enters the Krebs cycle.',
        'Each turn of the cycle releases two molecules of carbon dioxide and produces NADH, FADH2 and one ATP.',
      ],
      cards: [],
    },
  ],
}

export const ivyQuotes = [
  'Little by little, the ivy reaches the top.',
  'One focused session today is a stronger root tomorrow.',
  'You do not have to know it yet. You only have to keep going.',
  'Rest is part of growing, too.',
]
