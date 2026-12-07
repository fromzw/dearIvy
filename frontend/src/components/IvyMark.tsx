export type IvyMood = 'welcome' | 'playful' | 'empathetic' | 'alert' | 'celebrate' | 'rest'

/** Ivy as a simple line mark of an ivy sprig (Section 4.2.7). Mood shows as a small motion. */
export function IvyMark({ mood = 'welcome', size = 28 }: { mood?: IvyMood; size?: number }) {
  return (
    <svg className={`ivy-mark ivy-${mood}`} width={size} height={size} viewBox="0 0 32 32" fill="none"
      stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {/* stem */}
      <path d="M9 29.5c1.5-5 1-9.5 3.5-14S19 8 22.5 3" />
      {/* three ivy leaves: pointed tips, heart-shaped bases */}
      <path className="leaf l1" d="M10.6 21.2c-2.6.6-5.2-.4-6.4-2.8 2.4-1.5 5.4-.9 6.4 2.8z" />
      <path className="leaf l2" d="M12.9 14.6c1.2-3 4.4-4.6 7.6-3.8-1 3.1-4.2 4.8-7.6 3.8z" />
      <path className="leaf l3" d="M19.7 7.2c-2.4-1.3-3.3-4-2.2-6.2 2.4.9 3.3 3.6 2.2 6.2z" />
    </svg>
  )
}
