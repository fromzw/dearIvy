export type IvyMood = 'welcome' | 'playful' | 'empathetic' | 'alert' | 'celebrate' | 'rest'

/** Ivy as a simple line mark of an ivy sprig (Section 4.2.7). Mood shows as a small motion. */
export function IvyMark({ mood = 'welcome', size = 28 }: { mood?: IvyMood; size?: number }) {
  return (
    <svg className={`ivy-mark ivy-${mood}`} width={size} height={size} viewBox="0 0 32 32" fill="none"
      stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6 28 C 12 22, 14 16, 22 6" />
      <path d="M11 21 c -5 0 -7 -3 -7 -6 c 4 -1 7 1 7 6 z" />
      <path d="M15 15 c 1 -5 5 -7 9 -6 c 0 4 -3 7 -9 6 z" />
      <path d="M19 9.5 c -3 -2 -3 -5 -1.5 -7 c 2.5 1 3 4 1.5 7 z" />
    </svg>
  )
}
