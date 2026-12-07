import { fontPairs, type FontPair } from './fonts'

// The student's appearance and study settings (STUDY_SETTINGS in the ERD).
export const themes = {
  Ivy: { light: '#8fc4a2', deep: '#2f6b4a' },
  Ocean: { light: '#8db8dc', deep: '#2b5f86' },
  Lavender: { light: '#b8a9e3', deep: '#5a4a96' },
  Amber: { light: '#e6b877', deep: '#87581a' },
  Rose: { light: '#e3a1ad', deep: '#8f3c4c' },
  Teal: { light: '#7fd0c4', deep: '#1f6b62' },
  Coral: { light: '#f0a58c', deep: '#9a4630' },
  Gold: { light: '#e8cf7a', deep: '#7a6418' },
  Sky: { light: '#9fd3f2', deep: '#22658c' },
  Silver: { light: '#d2d8df', deep: '#47505a' },
} as const
export type Theme = keyof typeof themes

// Animated: Chrome (default), Aurora and Sunset drift under a heavy blur and follow the pointer a little.
export const backgrounds = ['Chrome', 'Aurora', 'Sunset', 'Sage', 'Ocean', 'Dusk', 'Lavender', 'Forest', 'Midnight', 'Graphite', 'Custom'] as const
export const animatedBgs: readonly Background[] = ['Chrome', 'Aurora', 'Sunset']
export type Background = (typeof backgrounds)[number]

export const scenes = ['Rain', 'Starry night', 'Fireflies', 'Snow', 'Plain'] as const
export type Scene = (typeof scenes)[number]

export type CardTiming = 'after' | 'now' | 'session'
export type Mode = 'focus' | 'lecture' | 'review' | 'ambient'
export type Page = 'dashboard' | 'notes' | 'reports' | 'phone' | 'settings' | 'account'

export interface Prefs {
  theme: Theme
  bg: Background
  scene: Scene
  focusMin: number
  cardTiming: CardTiming
  reduceTransparency: boolean
  guardOn: boolean
  musicInBreaks: boolean
  spotify: boolean
  customBg: string | null // a downscaled JPEG data URL of the student's own picture
  bgDim: number // 0 to 70, percent darkening over a custom picture
  bgBlur: number // 0 to 24 px
  splash: boolean
  font: FontPair
  muteNotifs: boolean
  phoneSite: string | null // the web address phones open when they scan the laptop's code
}

export const defaultPrefs: Prefs = {
  theme: 'Ivy', bg: 'Chrome', scene: 'Rain', focusMin: 25, cardTiming: 'after',
  reduceTransparency: false, guardOn: true, musicInBreaks: false, spotify: false,
  customBg: null, bgDim: 35, bgBlur: 6, splash: true, font: 'Classic', muteNotifs: true, phoneSite: null,
}

const KEY = 'dearivy.prefs.v1'

/** Settings stay in this browser between visits (STUDY_SETTINGS until the API exists). */
export function loadPrefs(): Prefs {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return defaultPrefs
    const p = { ...defaultPrefs, ...JSON.parse(raw) } as Prefs
    if (!(p.theme in themes)) p.theme = defaultPrefs.theme
    if (!(p.font in fontPairs)) p.font = defaultPrefs.font
    if (!backgrounds.includes(p.bg) || (p.bg === 'Custom' && !p.customBg)) p.bg = defaultPrefs.bg
    return p
  } catch { return defaultPrefs }
}

/** Returns false when the browser refused (storage full or blocked), so the caller can say so. */
export function savePrefs(p: Prefs): boolean {
  try { localStorage.setItem(KEY, JSON.stringify(p)); return true } catch { return false }
}
