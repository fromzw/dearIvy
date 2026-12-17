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
export const Upload = (p: P) => <Icon {...p}><path d="M12 15.5V4.5M7.5 9L12 4.5 16.5 9M5 15v4.5h14V15" /></Icon>
export const Flag = (p: P) => <Icon {...p}><path d="M6 20.5V4.5M6 5h10l-2 3.5 2 3.5H6" /></Icon>
export const Note = (p: P) => <Icon {...p}><path d="M9.5 17.5V5.5l10-2v12" /><circle cx="7" cy="17.5" r="2.5" /><circle cx="17" cy="15.5" r="2.5" /></Icon>
export const Back = (p: P) => <Icon {...p}><path d="M14.5 6l-6 6 6 6" /></Icon>
export const Chevron = (p: P) => <Icon {...p}><path d="M9.5 6l6 6-6 6" /></Icon>
export const Minus = (p: P) => <Icon {...p}><path d="M6 12h12" /></Icon>
export const Plus = (p: P) => <Icon {...p}><path d="M12 5v14M5 12h14" /></Icon>
export const Image = (p: P) => <Icon {...p}><rect x="3.5" y="4.5" width="17" height="15" rx="2" /><circle cx="9" cy="10" r="1.8" /><path d="M20.5 16l-5-5-8 8.5" /></Icon>
export const Download = (p: P) => <Icon {...p}><path d="M12 4.5v11M7.5 11l4.5 4.5 4.5-4.5M5 19.5h14" /></Icon>
export const Lock = (p: P) => <Icon {...p}><rect x="5.5" y="10.5" width="13" height="10" rx="2" /><path d="M8.5 10.5V7.5a3.5 3.5 0 0 1 7 0v3" /></Icon>
export const ListCheck = (p: P) => <Icon {...p}><path d="M4 6.5l1.6 1.6L8.5 5M4 12.5l1.6 1.6 2.9-3.1M4 18.5l1.6 1.6 2.9-3.1M11.5 7h8.5M11.5 13h8.5M11.5 19h8.5" /></Icon>
export const Check = (p: P) => <Icon {...p}><path d="M5 12.5l4.5 4.5L19 7.5" /></Icon>

// Ringtone icons for the alarm picker in Settings
const bell = 'M6.5 16V11a5.5 5.5 0 0 1 11 0v5l1.5 2h-14z'
export const ringtoneIcons: Record<string, (p: P) => ReactNode> = {
  Off: (p) => <Icon {...p}><path d={bell} /><path d="M10 20.5h4M4 4l16 16" /></Icon>,
  Bell: (p) => <Icon {...p}><path d={bell} /><path d="M10 20.5h4M12 3.5v2" /></Icon>,
  Chimes: (p) => <Icon {...p}><path d="M4.5 4h15M8 4v8M12 4v12M16 4v6" /><circle cx="8" cy="13.5" r="1.5" /><circle cx="12" cy="17.5" r="1.5" /><circle cx="16" cy="11.5" r="1.5" /></Icon>,
  Marimba: (p) => <Icon {...p}><rect x="3.5" y="5" width="3.2" height="14" rx="1" /><rect x="8.3" y="6.5" width="3.2" height="11" rx="1" /><rect x="13.1" y="8" width="3.2" height="8" rx="1" /><path d="M21 4l-2.5 5" /><circle cx="18" cy="10.3" r="1.2" /></Icon>,
  Digital: (p) => <Icon {...p}><circle cx="12" cy="13" r="7" /><path d="M12 9.5V13l2.5 1.5M4.5 6l3-2.5M19.5 6l-3-2.5M8 20l-1.5 1.5M16 20l1.5 1.5" /></Icon>,
  Harp: (p) => <Icon {...p}><path d="M6 20.5V4c5.5.5 9.5 5 13 12.5v4z" /><path d="M9.5 6.5v14M13 9.5v11M16 13.5v7" /></Icon>,
  Piano: (p) => <Icon {...p}><rect x="3.5" y="5" width="17" height="14" rx="2" /><path d="M7.75 5v14M12 5v14M16.25 5v14" /><path d="M6.6 5v7.5M9 5v7.5M15.1 5v7.5M17.4 5v7.5" strokeWidth="2.4" /></Icon>,
  'Music box': (p) => <Icon {...p}><path d="M3.5 11h17v8.5h-17zM3.5 11l2-4.5h13l2 4.5M20.5 15h2" /><path d="M10 14.5v3M10 14.5l3-.8" /><circle cx="9" cy="17.5" r="1" /></Icon>,
  Birds: (p) => <Icon {...p}><path d="M3 12.5c3-1 5.5 0 7.5 2 .8-4.5 4-7.5 9.5-7.5-.8 5.5-3.5 9.5-8.5 10.5-4 .8-7-1.8-8.5-5z" /><path d="M10.5 14.5c-1 2-1 4 0 5.5" /><circle cx="17" cy="9.5" r=".6" fill="currentColor" /></Icon>,
  Gong: (p) => <Icon {...p}><circle cx="12" cy="10.5" r="6.5" /><circle cx="12" cy="10.5" r="2.2" /><path d="M4 21h16M6.5 21l2-5M17.5 21l-2-5" /></Icon>,
  Ivy: (p) => <Icon {...p}><path d="M7 21c1-4 .8-7 2.7-10.5S14.5 5 17 2" /><path d="M8.3 15.6c-2 .5-4-.3-5-2.2 1.9-1.1 4.2-.7 5 2.2z" /><path d="M10 10.6c.9-2.3 3.4-3.6 5.9-3-.8 2.4-3.2 3.7-5.9 3z" /><path d="M15.3 4.9c-1.9-1-2.6-3.1-1.7-4.8 1.9.7 2.6 2.8 1.7 4.8z" /></Icon>,
  Sunrise: (p) => <Icon {...p}><path d="M3.5 18.5h17M7 18.5a5 5 0 0 1 10 0M12 7V4.5M6 10.5L4.3 8.8M18 10.5l1.7-1.7" /></Icon>,
}
