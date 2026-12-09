/**
 * Battery saver. The animated backgrounds move very slowly (a blob crosses the screen in about a minute), yet the
 * browser redraws them, and the heavy blur over them, at the screen's full rate: 60 or 120 times a second. On a
 * phone that keeps the graphics chip busy the whole time the page is open, which is where most of the battery goes.
 *
 *   full   everything runs at the screen's rate (laptops and desktops on Auto)
 *   light  the same look, but slow looping motion is redrawn about 12 times a second instead of 60 to 120,
 *          which looks the same for motion this slow (phones and tablets on Auto)
 *   saver  slow looping motion stops, like the Still setting (Battery saver On, or a low battery on Auto)
 */
import { useEffect, useState, type RefObject } from 'react'

export const powerModes = ['Auto', 'On', 'Off'] as const
export type PowerMode = (typeof powerModes)[number]
export type PowerLevel = 'full' | 'light' | 'saver'

/** A touch screen with no mouse or trackpad: a phone or a tablet. */
export function isHandheld() {
  return window.matchMedia('(pointer: coarse)').matches && !window.matchMedia('(any-pointer: fine)').matches
}

type Battery = EventTarget & { charging: boolean; level: number }

/** True while the device runs on a battery below 20%, or the student asked the browser to save data. */
function useLowBattery() {
  const [low, setLow] = useState(() => (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true)
  useEffect(() => {
    const get = (navigator as Navigator & { getBattery?: () => Promise<Battery> }).getBattery
    if (!get) return // only some browsers (Chrome on Android, for one) say how full the battery is
    let battery: Battery | null = null
    const check = () => { if (battery) setLow(!battery.charging && battery.level <= 0.2) }
    get.call(navigator).then((b) => {
      battery = b
      check()
      b.addEventListener('levelchange', check)
      b.addEventListener('chargingchange', check)
    }).catch(() => {})
    return () => {
      battery?.removeEventListener('levelchange', check)
      battery?.removeEventListener('chargingchange', check)
    }
  }, [])
  return low
}

/** How much motion this device should run, from the student's Battery saver setting. */
export function usePowerLevel(mode: PowerMode, handheld = isHandheld()): PowerLevel {
  const low = useLowBattery()
  if (mode === 'Off') return 'full'
  if (mode === 'On' || low) return 'saver'
  return handheld ? 'light' : 'full'
}

/** Looping animations shorter than this (music bars, a blinking colon) keep the screen's full rate so they stay smooth. */
const SLOW_LOOP_MS = 3000
const STEP_FPS = 12

/**
 * Runs the slow, endless CSS animations inside `root` the way `how` says:
 *   run   at the screen's rate (the browser's normal behaviour)
 *   step  paused, and moved forward by hand about 12 times a second, so the page is redrawn far less often
 *   hold  paused where they are
 * Short animations, and ones that end (panels sliding in and the like), are left alone.
 */
export function useLoopPacing(root: RefObject<HTMLElement | null>, how: 'run' | 'step' | 'hold') {
  useEffect(() => {
    const el = root.current
    if (!el || typeof el.getAnimations !== 'function') return
    const ours = new Set<Animation>()
    const loops = () => el.getAnimations({ subtree: true }).filter((a) => {
      const t = a.effect?.getTiming()
      return t?.iterations === Infinity && Number(t.duration) >= SLOW_LOOP_MS
    })
    if (how === 'run') {
      // Hand back anything this hook paused before. CSS no longer controls an animation once a script has paused it.
      loops().forEach((a) => { if (a.playState === 'paused' && !el.closest('.motion-still')) a.play() })
      return
    }
    let last = performance.now()
    const tick = () => {
      const now = performance.now()
      const dt = Math.min(now - last, 1000) // after a hidden spell, carry on from where it was rather than jump
      last = now
      if (document.hidden) return
      // Read everything first, then write, so the browser works out the styles once per tick rather than per animation.
      const plan = loops().map((a) => ({ a, running: a.playState !== 'paused', at: Number(a.currentTime ?? 0), known: ours.has(a) }))
      for (const { a, running, at, known } of plan) {
        if (running) a.pause()
        if (how === 'step' && known) a.currentTime = at + dt
        ours.add(a)
      }
    }
    tick()
    // Holding only needs to catch animations that start later (a new background, say), so once a second is plenty.
    const id = window.setInterval(tick, how === 'step' ? 1000 / STEP_FPS : 1000)
    return () => window.clearInterval(id)
  }, [root, how])
}
