// The student's appearance and study settings (STUDY_SETTINGS in the ERD).
export const themes = {
  Ivy: { light: '#8fc4a2', deep: '#2f6b4a' },
  Ocean: { light: '#8db8dc', deep: '#2b5f86' },
  Lavender: { light: '#b8a9e3', deep: '#5a4a96' },
  Amber: { light: '#e6b877', deep: '#87581a' },
  Rose: { light: '#e3a1ad', deep: '#8f3c4c' },
} as const
export type Theme = keyof typeof themes

export const backgrounds = ['Chrome', 'Sage', 'Ocean', 'Dusk', 'Lavender', 'Graphite'] as const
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
}

export const defaultPrefs: Prefs = {
  theme: 'Ivy', bg: 'Chrome', scene: 'Rain', focusMin: 25, cardTiming: 'after',
  reduceTransparency: false, guardOn: true, musicInBreaks: false, spotify: false,
}
