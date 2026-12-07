// Font pairs the student can choose in Settings. All are bundled with the app, so they work offline.
import '@fontsource-variable/space-grotesk'
import '@fontsource-variable/inter'
import '@fontsource-variable/playfair-display'
import '@fontsource-variable/dm-sans'
import '@fontsource-variable/nunito'
import '@fontsource-variable/syne'
import '@fontsource-variable/manrope'
import '@fontsource/dm-serif-display/400.css'
import '@fontsource-variable/outfit'
import '@fontsource/caveat/700.css'
import '@fontsource/space-mono/400.css'
import '@fontsource/space-mono/700.css'
import '@fontsource-variable/ibm-plex-sans'

export const fontPairs = {
  Classic: { display: "'Fraunces Variable', Georgia, serif", body: "'Plus Jakarta Sans', system-ui, sans-serif", weight: 700, timer: 1, size: 1, note: 'Fraunces + Plus Jakarta Sans' },
  Modern: { display: "'Space Grotesk Variable', system-ui, sans-serif", body: "'Inter Variable', system-ui, sans-serif", weight: 700, timer: 1, size: 1, note: 'Space Grotesk + Inter' },
  Elegant: { display: "'Playfair Display Variable', Georgia, serif", body: "'DM Sans Variable', system-ui, sans-serif", weight: 700, timer: 1, size: 1, note: 'Playfair Display + DM Sans' },
  Friendly: { display: "'Nunito Variable', system-ui, sans-serif", body: "'Nunito Variable', system-ui, sans-serif", weight: 800, timer: 1, size: 1, note: 'Nunito, rounded' },
  Bold: { display: "'Syne Variable', system-ui, sans-serif", body: "'Manrope Variable', system-ui, sans-serif", weight: 800, timer: 0.66, size: 1, note: 'Syne + Manrope' },
  Editorial: { display: "'DM Serif Display', Georgia, serif", body: "'Outfit Variable', system-ui, sans-serif", weight: 400, timer: 1.05, size: 1.05, note: 'DM Serif Display + Outfit' },
  Notebook: { display: "'Caveat', cursive", body: "'Nunito Variable', system-ui, sans-serif", weight: 700, timer: 1.3, size: 1.25, note: 'Caveat handwriting + Nunito' },
  Technical: { display: "'Space Mono', ui-monospace, monospace", body: "'IBM Plex Sans Variable', system-ui, sans-serif", weight: 700, timer: 0.78, size: 0.95, note: 'Space Mono + IBM Plex Sans' },
} as const
export type FontPair = keyof typeof fontPairs

/** Sets the chosen pair on the page root, so every screen (splash and phone included) follows it. */
export function applyFont(name: FontPair) {
  const f = fontPairs[name] ?? fontPairs.Classic
  const r = document.documentElement.style
  r.setProperty('--font-display', f.display)
  r.setProperty('--font-body', f.body)
  r.setProperty('--display-weight', String(f.weight))
  r.setProperty('--timer-scale', String(f.timer))
  r.setProperty('--display-scale', String(f.size))
}
