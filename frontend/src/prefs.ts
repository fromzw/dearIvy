import { fontPairs, type FontPair } from './fonts'
import { powerModes, type PowerMode } from './lib/power'
import { alarms, type Alarm } from './lib/alerts'
import { clampTimer, cleanReminders, timerLimits, type StudyReminder, type TimerKey } from './lib/studyRules'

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

// Animated backgrounds drift under a heavy blur and follow the pointer a little. Chrome is the default.
export const backgrounds = ['Chrome', 'Aurora', 'Sunset', 'Nebula', 'Lagoon', 'Ember', 'Blossom', 'Prism', 'Matcha', 'Sage', 'Ocean', 'Dusk', 'Lavender', 'Forest', 'Midnight', 'Graphite', 'Custom'] as const
export const animatedBgs: readonly Background[] = ['Chrome', 'Aurora', 'Sunset', 'Nebula', 'Lagoon', 'Ember', 'Blossom', 'Prism', 'Matcha']
export type Variant = 'chrome' | 'aurora' | 'sunset' | 'nebula' | 'lagoon' | 'ember' | 'blossom' | 'prism' | 'matcha'

// Appearance options beyond colour and font
export const motions = ['Still', 'Calm', 'Lively'] as const
export type Motion = (typeof motions)[number]
export const glassStyles = ['Frosted', 'Clear', 'Tinted', 'Solid'] as const
export type GlassStyle = (typeof glassStyles)[number]
export const cornerStyles = ['Sharp', 'Soft', 'Round'] as const
export type Corners = (typeof cornerStyles)[number]
export const glows = ['Off', 'Soft', 'Vivid'] as const
export type Glow = (typeof glows)[number]
export const overlays = ['None', 'Pulse', 'Sparkle', 'Waves'] as const
export type Overlay = (typeof overlays)[number]
export const colourTemps = ['Cool', 'Neutral', 'Warm'] as const
export type ColourTemp = (typeof colourTemps)[number]
export const clockStyles = ['Ring', 'Digital', 'Flip', 'Analog', 'Dots', 'Minimal'] as const
export type ClockStyle = (typeof clockStyles)[number]
export type Background = (typeof backgrounds)[number]

export type CardTiming = 'after' | 'now' | 'session'
export type Mode = 'focus' | 'lecture' | 'review' | 'ivy'
// The modes a student can give their look to. Modes left out use a plain dark background (Lecture stays light).
export const modeNames: [Mode, string][] = [['focus', 'Focus'], ['lecture', 'Lecture'], ['review', 'Review'], ['ivy', 'Ivy']]
export type Page = 'dashboard' | 'checklist' | 'notes' | 'reports' | 'phone' | 'settings' | 'account'

export type { StudyReminder } from './lib/studyRules'

export interface Prefs {
  theme: Theme
  bg: Background
  styleModes: Mode[] // which modes show the background and appearance settings below
  focusMin: number
  shortMin: number // short break (FR2)
  longMin: number // long break
  longEvery: number // focus intervals before a long break
  breakAlerts: boolean // notify when a break starts and chime 30 s before it ends (C6)
  alarm: Alarm // the one ringtone for when focus starts, a break starts and the session ends, or Off
  reviewReminders: boolean // remind once a day when cards are due (E3)
  reminderAt: string // the time of day for the review reminder, HH:MM
  studyReminders: StudyReminder[] // own times to be told to study, can have lots
  cardTiming: CardTiming
  dailyReviews: number // the daily review target (FR13): most cards in a day's review queue
  reduceTransparency: boolean
  guardOn: boolean
  musicInBreaks: boolean
  spotify: boolean // unused, kept so older saved settings still load
  spotifyUrl: string | null // a Spotify playlist, album or track link the student pasted
  customBg: string | null // a downscaled JPEG data URL of the student's own picture
  bgDim: number // 0 to 70, percent darkening over a custom picture
  bgBlur: number // 0 to 24 px
  splash: boolean
  font: FontPair
  muteNotifs: boolean
  phoneSite: string | null // the web address phones open when they scan the laptop's code
  motion: Motion
  glass: GlassStyle
  corners: Corners
  glow: Glow
  overlay: Overlay
  clock: ClockStyle
  accentShift: boolean // let the accent colour slowly cycle through neighbouring hues
  power: PowerMode // Battery saver: Auto eases off on phones and tablets and on a low battery
  colourTemp: ColourTemp // a light cool or warm tint over the whole screen; Warm is easier on the eyes at night
  showQuote: boolean // false folds Ivy's motivation card down to a small button
}

// Timer choices (FR2): the report's defaults are 25, 5 and 15 minutes, and a long break after every fourth interval.
export const focusLengths = [15, 25, 30, 45, 60]
export const shortBreaks = [3, 5, 10]
export const longBreaks = [10, 15, 20, 30]
export const longEveryChoices = [2, 3, 4, 5, 6]
export const reminderTimes = ['08:00', '13:00', '17:00', '19:00', '21:00']

export { timerLimits, clampTimer, type TimerKey } from './lib/studyRules'

export const defaultPrefs: Prefs = {
  theme: 'Ivy', bg: 'Chrome', styleModes: ['focus', 'review', 'ivy'], focusMin: 25, shortMin: 5, longMin: 15, longEvery: 4,
  breakAlerts: true, alarm: 'Bell', reviewReminders: true, reminderAt: '19:00', studyReminders: [], cardTiming: 'after', dailyReviews: 50,
  reduceTransparency: false, guardOn: true, musicInBreaks: false, spotify: false, spotifyUrl: null,
  customBg: null, bgDim: 35, bgBlur: 6, splash: true, font: 'Classic', muteNotifs: true, phoneSite: null,
  motion: 'Calm', glass: 'Frosted', corners: 'Soft', glow: 'Soft', overlay: 'None', clock: 'Ring', accentShift: false, power: 'Auto',
  showQuote: true, colourTemp: 'Neutral',
}

const KEY = 'dearivy.prefs.v1'

/** Settings stay in this browser between visits (STUDY_SETTINGS until the API exists). */
export function loadPrefs(): Prefs {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return defaultPrefs
    const p = { ...defaultPrefs, ...JSON.parse(raw) } as Prefs
    delete (p as Partial<Prefs> & { scene?: string }).scene // the old Ambient scenes are gone; Ivy mode uses the look below
    p.styleModes = Array.isArray(p.styleModes) ? p.styleModes.filter((m) => modeNames.some(([k]) => k === m)) : defaultPrefs.styleModes
    if (!(p.theme in themes)) p.theme = defaultPrefs.theme
    if (!(p.font in fontPairs)) p.font = defaultPrefs.font
    if (!motions.includes(p.motion)) p.motion = defaultPrefs.motion
    if (!glassStyles.includes(p.glass)) p.glass = defaultPrefs.glass
    p.corners = 'Soft' // corners are always soft; the old Sharp and Round choices are no longer offered
    if (!glows.includes(p.glow)) p.glow = defaultPrefs.glow
    if ((p.overlay as string) === 'Bokeh') p.overlay = 'Pulse'
    if (!overlays.includes(p.overlay)) p.overlay = defaultPrefs.overlay
    delete (p as Partial<Prefs> & { ring?: string }).ring // the old ring and dial styles are gone
    if ((p.alarm as string) === 'Pulse') p.alarm = 'Ivy' // the Pulse ringtone was replaced by Ivy
    if (!alarms.includes(p.alarm)) p.alarm = defaultPrefs.alarm
    if (!clockStyles.includes(p.clock)) p.clock = defaultPrefs.clock
    if (!powerModes.includes(p.power)) p.power = defaultPrefs.power
    if (!colourTemps.includes(p.colourTemp)) p.colourTemp = defaultPrefs.colourTemp
    if (typeof p.showQuote !== 'boolean') p.showQuote = defaultPrefs.showQuote
    // any whole number in range is fine now, not just the preset ones
    for (const k of Object.keys(timerLimits) as TimerKey[]) p[k] = clampTimer(k, Number(p[k])) ?? defaultPrefs[k]
    p.studyReminders = cleanReminders(p.studyReminders)
    if (typeof p.breakAlerts !== 'boolean') p.breakAlerts = defaultPrefs.breakAlerts
    if (typeof p.reviewReminders !== 'boolean') p.reviewReminders = defaultPrefs.reviewReminders
    if (!reminderTimes.includes(p.reminderAt)) p.reminderAt = defaultPrefs.reminderAt
    if (p.reduceTransparency) { p.glass = 'Solid'; p.reduceTransparency = false }
    if (!backgrounds.includes(p.bg) || (p.bg === 'Custom' && !p.customBg)) p.bg = defaultPrefs.bg
    return p
  } catch { return defaultPrefs }
}

/** Returns false when the browser refused (storage full or blocked), so the caller can say so. */
export function savePrefs(p: Prefs): boolean {
  try { localStorage.setItem(KEY, JSON.stringify(p)); return true } catch { return false }
}
