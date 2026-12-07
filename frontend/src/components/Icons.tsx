// Small line icons in one stroke style, sized to sit beside Plus Jakarta Sans text.
import type { ReactNode } from 'react'

function Icon({ children, size = 18 }: { children: ReactNode; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
  )
}

type P = { size?: number }
export const Clock = (p: P) => <Icon {...p}><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></Icon>
export const Monitor = (p: P) => <Icon {...p}><rect x="3.5" y="4.5" width="17" height="11.5" rx="2" /><path d="M9 20h6M12 16v4" /></Icon>
export const Cards = (p: P) => <Icon {...p}><rect x="5.5" y="3.5" width="13" height="17" rx="2" /><path d="M9 8.5h6M9 12h6M9 15.5h3.5" /></Icon>
export const Moon = (p: P) => <Icon {...p}><path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z" /></Icon>
export const Grid = (p: P) => <Icon {...p}><rect x="4" y="4" width="6.5" height="6.5" rx="1.2" /><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.2" /><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.2" /><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.2" /></Icon>
export const Doc = (p: P) => <Icon {...p}><path d="M6.5 3.5h7l4 4v13h-11z" /><path d="M13.5 3.5v4h4" /></Icon>
export const Bars = (p: P) => <Icon {...p}><path d="M6 20v-7M12 20V5M18 20v-10" /></Icon>
export const Phone = (p: P) => <Icon {...p}><rect x="7" y="3" width="10" height="18" rx="2.2" /><path d="M11 17.5h2" /></Icon>
export const Sliders = (p: P) => <Icon {...p}><path d="M4 7h10M18 7h2M4 17h4M12 17h8" /><circle cx="16" cy="7" r="2" /><circle cx="10" cy="17" r="2" /></Icon>
export const User = (p: P) => <Icon {...p}><circle cx="12" cy="8.5" r="3.8" /><path d="M4.5 20c1.3-3.6 4.2-5.3 7.5-5.3s6.2 1.7 7.5 5.3" /></Icon>
export const Close = (p: P) => <Icon {...p}><path d="M6.5 6.5l11 11M17.5 6.5l-11 11" /></Icon>
export const Refresh = (p: P) => <Icon {...p}><path d="M19 12a7 7 0 1 1-2.1-5" /><path d="M19 4.5V8h-3.5" /></Icon>
export const Play = (p: P) => <Icon {...p}><path d="M8 5.5v13l10.5-6.5z" fill="currentColor" stroke="none" /></Icon>
export const Pause = (p: P) => <Icon {...p}><path d="M9 6v12M15 6v12" strokeWidth="2.4" /></Icon>
export const Skip = (p: P) => <Icon {...p}><path d="M6.5 6l8 6-8 6z" /><path d="M17.5 6v12" /></Icon>
export const Volume = (p: P) => <Icon {...p}><path d="M4.5 9.5h3l4.5-4v13l-4.5-4h-3z" /><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" /></Icon>
export const Book = (p: P) => <Icon {...p}><path d="M12 6.5c-2-1.5-5-2-8-1.5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5V5c-3-.5-6 0-8 1.5zM12 6.5v13" /></Icon>
export const Shield = (p: P) => <Icon {...p}><path d="M12 3.5l7 2.8v5.2c0 4.3-3 7.6-7 9-4-1.4-7-4.7-7-9V6.3z" /></Icon>
export const Pen = (p: P) => <Icon {...p}><path d="M14.5 5.5l4 4L8 20H4v-4z" /></Icon>
export const Send = (p: P) => <Icon {...p}><path d="M5 12h14M13 6l6 6-6 6" /></Icon>
export const Minus = (p: P) => <Icon {...p}><path d="M6 12h12" /></Icon>
export const Upload = (p: P) => <Icon {...p}><path d="M12 15.5V4.5M7.5 9L12 4.5 16.5 9M5 15v4.5h14V15" /></Icon>
export const Flag = (p: P) => <Icon {...p}><path d="M6 20.5V4.5M6 5h10l-2 3.5 2 3.5H6" /></Icon>
export const Note = (p: P) => <Icon {...p}><path d="M9.5 17.5V5.5l10-2v12" /><circle cx="7" cy="17.5" r="2.5" /><circle cx="17" cy="15.5" r="2.5" /></Icon>
export const Back = (p: P) => <Icon {...p}><path d="M14.5 6l-6 6 6 6" /></Icon>
export const Chevron = (p: P) => <Icon {...p}><path d="M9.5 6l6 6-6 6" /></Icon>
export const Plus = (p: P) => <Icon {...p}><path d="M12 5v14M5 12h14" /></Icon>
export const Image = (p: P) => <Icon {...p}><rect x="3.5" y="4.5" width="17" height="15" rx="2" /><circle cx="9" cy="10" r="1.8" /><path d="M20.5 16l-5-5-8 8.5" /></Icon>
export const Download = (p: P) => <Icon {...p}><path d="M12 4.5v11M7.5 11l4.5 4.5 4.5-4.5M5 19.5h14" /></Icon>
export const Lock = (p: P) => <Icon {...p}><rect x="5.5" y="10.5" width="13" height="10" rx="2" /><path d="M8.5 10.5V7.5a3.5 3.5 0 0 1 7 0v3" /></Icon>
export const Check = (p: P) => <Icon {...p}><path d="M5 12.5l4.5 4.5L19 7.5" /></Icon>
