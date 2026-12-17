import { useRef, useState } from 'react'
import { Image as ImageIcon, ringtoneIcons } from '../components/Icons'
import { shrinkImage } from '../lib/image'
import { fontPairs, type FontPair } from '../fonts'
import { isMac, type QuietState } from '../hooks/useQuietMode'
import { phoneSite } from '../phone/pairing'
import { spotifyEmbed } from '../lib/spotify'
import { powerModes, type PowerMode } from '../lib/power'
import { alarms, askToNotify, canNotify, notifyAllowed, previewRing, unlockAudio } from '../lib/alerts'
import { dayNames, nextReminder } from '../hooks/useStudyReminders'
import {
  animatedBgs, backgrounds, clampTimer, clockStyles, colourTemps, focusLengths, glassStyles, glows, longBreaks, longEveryChoices, modeNames, motions, overlays, reminderTimes, shortBreaks, themes, timerLimits,
  type Background, type CardTiming, type Mode, type Prefs, type StudyReminder, type Theme, type TimerKey,
} from '../prefs'

const bgHint = (b: Background) => (b === 'Chrome' ? 'default · animated' : animatedBgs.includes(b) ? 'animated' : '')
const lookNote = (ms: Mode[]) => {
  const off = modeNames.filter(([m]) => !ms.includes(m)).map(([, l]) => l)
  if (!off.length) return 'Every mode uses your look.'
  return `${off.join(', ')} ${off.length === 1 ? 'keeps' : 'keep'} a plain background${off.includes('Lecture') ? ' (Lecture stays light for slides)' : ''}. Theme colour and font apply everywhere.`
}
const powerNote: Record<PowerMode, string> = {
  Auto: 'Battery saver · Auto: on phones and tablets the background is redrawn less often (it looks the same), and motion stops when the battery is low.',
  On: 'Battery saver · On: background motion stops and the Pulse light rests until music plays. Best for long sessions on battery.',
  Off: 'Battery saver · Off: everything moves at your screen’s full rate, even on a phone.',
}
const opts = <T extends string>(xs: readonly T[]): [T, string][] => xs.map((x) => [x, x])

function Toggle({ label, sub, on, set }: { label: string; sub: string; on: boolean; set: (v: boolean) => void }) {
  return (
    <div className="toggle-row">
      <div><span>{label}</span><small>{sub}</small></div>
      <button className={`toggle ${on ? 'on' : ''}`} role="switch" aria-checked={on} aria-label={label} onClick={() => set(!on)}><span /></button>
    </div>
  )
}

function Segmented<T extends string | number>({ label, value, options, set }: { label: string; value: T; options: [T, string][]; set: (v: T) => void }) {
  return (
    <div className="seg-group">
      <p className="section-label">{label}</p>
      <div className="segmented" role="radiogroup" aria-label={label}>
        {options.map(([v, text]) => (
          <button key={String(v)} role="radio" aria-checked={v === value} className={v === value ? 'on' : ''} onClick={() => set(v)}>{text}</button>
        ))}
      </div>
    </div>
  )
}

// a timer choice: the usual presets plus Custom, which opens a box to type any number
function TimerPick({ label, k, value, presets, unit, set }: { label: string; k: TimerKey; value: number; presets: number[]; unit: (n: number) => string; set: (v: number) => void }) {
  const [custom, setCustom] = useState(!presets.includes(value))
  const [draft, setDraft] = useState(String(value))
  const [lo, hi] = timerLimits[k]
  const apply = (raw: string) => { const v = clampTimer(k, Number(raw)); if (v !== null && raw.trim()) { set(v); setDraft(String(v)) } else setDraft(String(value)) }
  return (
    <div className="seg-group">
      <p className="section-label">{label}</p>
      <div className="segmented timer-seg" role="radiogroup" aria-label={label}>
        {presets.map((v) => (
          <button key={v} role="radio" aria-checked={!custom && v === value} className={!custom && v === value ? 'on' : ''}
            onClick={() => { setCustom(false); set(v); setDraft(String(v)) }}>{unit(v)}</button>
        ))}
        <button role="radio" aria-checked={custom} className={custom ? 'on' : ''} onClick={() => setCustom(true)}>Custom</button>
      </div>
      {custom && (
        <label className="timer-custom">
          <input type="number" min={lo} max={hi} step={1} value={draft} inputMode="numeric" aria-label={`${label}, custom`}
            onChange={(e) => setDraft(e.target.value)} onBlur={(e) => apply(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') apply((e.target as HTMLInputElement).value) }} />
          <span className="muted small">{k === 'longEvery' ? 'intervals' : 'min'} · {lo} to {hi}</span>
        </label>
      )}
    </div>
  )
}

const allDays = [0, 1, 2, 3, 4, 5, 6]
const daysText = (d: number[]) => d.length === 7 ? 'Every day' : d.join() === '1,2,3,4,5' ? 'Weekdays' : d.join() === '0,6' ? 'Weekends' : d.length ? d.map((x) => dayNames[x]).join(', ') : 'No days picked'
const nextText = (d: Date | null) => {
  if (!d) return 'No reminders on.'
  const now = new Date()
  const tmr = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  const day = d.toDateString() === now.toDateString() ? 'today' : d.toDateString() === tmr.toDateString() ? 'tomorrow' : d.toLocaleDateString([], { weekday: 'long' })
  return `Next one ${day} at ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`
}

// study reminders: add as many times as you want, each with its own days and a note
function StudyReminders({ list, set, onTurnOn }: { list: StudyReminder[]; set: (xs: StudyReminder[]) => void; onTurnOn: () => void }) {
  const [at, setAt] = useState('09:00')
  const [label, setLabel] = useState('')
  const change = (id: string, patch: Partial<StudyReminder>) => set(list.map((r) => (r.id === id ? { ...r, ...patch } : r)))
  const add = () => {
    if (!/^\d\d:\d\d$/.test(at)) return
    set([...list, { id: `r${Date.now().toString(36)}`, at, days: allDays, label: label.trim().slice(0, 60), on: true }].sort((a, b) => a.at.localeCompare(b.at)))
    setLabel('')
    onTurnOn()
  }
  return (
    <div className="study-reminders">
      <div><span>Study reminders</span><small>Pick your own times and Ivy tells you when it’s time to study. Add as many as you like. {nextText(nextReminder(list))}</small></div>
      {list.map((r) => (
        <div key={r.id} className={`sr-row ${r.on ? '' : 'off'}`}>
          <input type="time" className="site-input sr-time" value={r.at} aria-label="Reminder time"
            onChange={(e) => { if (e.target.value) change(r.id, { at: e.target.value }) }} />
          <input className="site-input sr-label" placeholder="Note (optional)" value={r.label} maxLength={60} aria-label="Reminder note"
            onChange={(e) => change(r.id, { label: e.target.value })} />
          <span className="sr-days" role="group" aria-label={`Days: ${daysText(r.days)}`}>
            {allDays.map((d) => {
              const on = r.days.includes(d)
              return <button key={d} className={`chip ${on ? 'on' : ''}`} aria-pressed={on} title={dayNames[d]}
                onClick={() => change(r.id, { days: on ? r.days.filter((x) => x !== d) : [...r.days, d].sort() })}>{dayNames[d][0]}</button>
            })}
          </span>
          <button className={`toggle ${r.on ? 'on' : ''}`} role="switch" aria-checked={r.on} aria-label={`Reminder at ${r.at}`} onClick={() => change(r.id, { on: !r.on })}><span /></button>
          <button className="link-btn" aria-label={`Delete reminder at ${r.at}`} onClick={() => set(list.filter((x) => x.id !== r.id))}>Delete</button>
        </div>
      ))}
      <div className="sr-row sr-new">
        <input type="time" className="site-input sr-time" value={at} onChange={(e) => setAt(e.target.value)} aria-label="New reminder time" />
        <input className="site-input sr-label" placeholder="Note, e.g. maths revision (optional)" value={label} maxLength={60} aria-label="New reminder note"
          onChange={(e) => setLabel(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') add() }} />
        <button className="btn btn-accent sm" onClick={add}>Add reminder</button>
      </div>
    </div>
  )
}

function SpotifyRow({ url, set }: { url: string | null; set: (v: string | null) => void }) {
  const [draft, setDraft] = useState(url ?? '')
  const [bad, setBad] = useState(false)
  const connect = () => { if (spotifyEmbed(draft)) { set(draft.trim()); setBad(false) } else setBad(true) }
  return (
    <div className="toggle-row site-row spotify-row">
      <div>
        <span>Spotify</span>
        <small>{url ? 'Connected · choose Spotify in the music player. Works with free accounts.'
          : 'Paste a playlist, album or song link from Spotify. Works with free accounts: sign in to Spotify in this browser for full songs, otherwise it plays 30-second previews. Or connect your Spotify account under Account to pick from your playlists.'}</small>
        {bad && <small className="form-error">That doesn’t look like a Spotify link. In Spotify, choose Share › Copy link.</small>}
      </div>
      {url ? <button className="btn btn-ghost sm" onClick={() => { set(null); setDraft('') }}>Disconnect</button> : (
        <span className="spotify-connect">
          <input className="site-input" type="url" placeholder="https://open.spotify.com/playlist/…" value={draft}
            onChange={(e) => { setDraft(e.target.value); setBad(false) }} onKeyDown={(e) => { if (e.key === 'Enter') connect() }} aria-label="Spotify link" />
          <button className="btn btn-accent sm" onClick={connect}>Connect</button>
        </span>
      )}
    </div>
  )
}

/** Settings (Figure 4.8): backgrounds and where they show, theme colours, timer, card timing and switches. */
export function Settings({ prefs, set, saveError, quiet = 'web' }: { prefs: Prefs; set: (p: Partial<Prefs>) => void; saveError: boolean; quiet?: QuietState }) {
  const file = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [, setAsked] = useState(0) // redraws once the browser answers the notification question
  const notifyNote = (on: boolean) => !on ? '' : notifyAllowed() ? ' · with a notification when DearIvy is in the background'
    : canNotify() && Notification.permission === 'denied' ? ' · notifications are blocked for this site, so only inside DearIvy' : ''
  const upload = async (f: File) => {
    setErr(null)
    if (!f.type.startsWith('image/')) return setErr('Please choose a picture (JPEG, PNG or WebP).')
    setBusy(true)
    try { set({ customBg: await shrinkImage(f), bg: 'Custom' }) } catch (e) { setErr((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <div className="settings">
      <p className="section-label">Your look <span>· the background, floating light, panels, glow, motion and colour drift below</span></p>
      <div className="look-modes" role="group" aria-label="Use your look in these modes">
        <span className="muted small">Use it in</span>
        {modeNames.map(([m, label]) => {
          const on = prefs.styleModes.includes(m)
          return (
            <button key={m} role="switch" aria-checked={on} className={`chip look-chip ${on ? 'on' : ''}`}
              onClick={() => set({ styleModes: on ? prefs.styleModes.filter((x) => x !== m) : [...prefs.styleModes, m] as Mode[] })}>
              <span className="look-tick" aria-hidden="true" />{label}
            </button>
          )
        })}
        <small className="muted look-note">{lookNote(prefs.styleModes)}</small>
      </div>
      <p className="section-label">Background <span>· animated ones drift slowly</span></p>
      <div className="tiles">
        {backgrounds.filter((b) => b !== 'Custom').map((b) => (
          <button key={b} className={`tile-pick bgt-${b.toLowerCase()} ${animatedBgs.includes(b) ? 'anim' : ''} ${prefs.bg === b ? 'on' : ''}`} aria-pressed={prefs.bg === b} onClick={() => set({ bg: b as Background })}>
            <span>{b}</span>{bgHint(b) && <small>{bgHint(b)}</small>}
          </button>
        ))}
        <button className={`tile-pick bgt-custom ${prefs.bg === 'Custom' ? 'on' : ''}`} aria-pressed={prefs.bg === 'Custom'}
          style={prefs.customBg ? { backgroundImage: `url("${prefs.customBg}")` } : undefined}
          onClick={() => (prefs.customBg && prefs.bg !== 'Custom' ? set({ bg: 'Custom' }) : file.current?.click())}>
          {!prefs.customBg && <ImageIcon size={22} />}
          <span>{busy ? 'Loading…' : prefs.customBg ? 'Your picture' : 'Upload your own'}</span>
        </button>
      </div>
      <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); e.target.value = '' }} />
      {err && <p className="form-error" role="alert">{err}</p>}
      {prefs.bg === 'Custom' && prefs.customBg && (
        <div className="custom-controls">
          <label>Dim <input type="range" min={0} max={70} value={prefs.bgDim} onChange={(e) => set({ bgDim: +e.target.value })} /> <span>{prefs.bgDim}%</span></label>
          <label>Blur <input type="range" min={0} max={24} value={prefs.bgBlur} onChange={(e) => set({ bgBlur: +e.target.value })} /> <span>{prefs.bgBlur}px</span></label>
          <button className="link-btn" onClick={() => file.current?.click()}>Change picture</button>
          <button className="link-btn" onClick={() => set({ customBg: null, bg: 'Chrome' })}>Remove</button>
        </div>
      )}
      {saveError && <p className="form-error" role="alert">This browser couldn’t save your settings, so they’ll reset next visit. A smaller picture usually fixes it.</p>}
      <p className="section-label">Theme colour</p>
      <div className="theme-pills">
        {(Object.keys(themes) as Theme[]).map((t) => (
          <button key={t} className={`pill ${prefs.theme === t ? 'on' : ''}`} aria-pressed={prefs.theme === t} onClick={() => set({ theme: t })}>
            <span className="dot" style={{ background: themes[t].light }} />{t}
          </button>
        ))}
      </div>
      <label className="shift-row">
        <input type="checkbox" checked={prefs.accentShift} onChange={(e) => set({ accentShift: e.target.checked })} />
        <span>Colour drift</span><small>the theme colour slowly shifts through neighbouring hues</small>
      </label>
      <p className="section-label appearance-head">Clock</p>
      <div className="clock-picks" role="radiogroup" aria-label="Clock style">
        {clockStyles.map((c) => (
          <button key={c} role="radio" aria-checked={prefs.clock === c} className={`clock-pick cp-${c.toLowerCase()} ${prefs.clock === c ? 'on' : ''}`} onClick={() => set({ clock: c })}>
            <span className="cp-art" aria-hidden="true"><i /><b>25:00</b></span>
            <span>{c}</span>
          </button>
        ))}
      </div>
      <p className="section-label appearance-head">Appearance</p>
      <div className="seg-row appearance">
        <Segmented label="Motion" value={prefs.motion} set={(v) => set({ motion: v })} options={opts(motions)} />
        <Segmented label="Panels" value={prefs.glass} set={(v) => set({ glass: v })} options={opts(glassStyles)} />
        <Segmented label="Glow" value={prefs.glow} set={(v) => set({ glow: v })} options={opts(glows)} />
        <Segmented label="Floating light" value={prefs.overlay} set={(v) => set({ overlay: v })} options={opts(overlays)} />
        <Segmented label="Colour temperature" value={prefs.colourTemp} set={(v) => set({ colourTemp: v })} options={opts(colourTemps)} />
        <Segmented label="Battery saver" value={prefs.power} set={(v) => set({ power: v })} options={opts(powerModes)} />
      </div>
      <p className="muted small power-note">{powerNote[prefs.power]}</p>
      <p className="section-label">Font <span>· all built in, work offline</span></p>
      <div className="font-picks" role="radiogroup" aria-label="Font">
        {(Object.keys(fontPairs) as FontPair[]).map((f) => (
          <button key={f} role="radio" aria-checked={prefs.font === f} className={`font-pick ${prefs.font === f ? 'on' : ''}`} onClick={() => set({ font: f })}>
            <span className="fp-sample" style={{ fontFamily: fontPairs[f].display, fontWeight: fontPairs[f].weight }}>Aa</span>
            <span className="fp-name" style={{ fontFamily: fontPairs[f].body }}>{f}</span>
            <small style={{ fontFamily: fontPairs[f].body }}>{fontPairs[f].note}</small>
          </button>
        ))}
      </div>
      <div className="seg-row">
        <TimerPick label="Focus length" k="focusMin" value={prefs.focusMin} presets={focusLengths} unit={(m) => `${m} min`} set={(v) => set({ focusMin: v })} />
        <TimerPick label="Short break" k="shortMin" value={prefs.shortMin} presets={shortBreaks} unit={(m) => `${m} min`} set={(v) => set({ shortMin: v })} />
        <TimerPick label="Long break" k="longMin" value={prefs.longMin} presets={longBreaks} unit={(m) => `${m} min`} set={(v) => set({ longMin: v })} />
        <TimerPick label="Long break after (intervals)" k="longEvery" value={prefs.longEvery} presets={longEveryChoices} unit={(n) => `${n}`} set={(v) => set({ longEvery: v })} />
        <Segmented<CardTiming> label="Show study cards" value={prefs.cardTiming} set={(v) => set({ cardTiming: v })}
          options={[['after', 'After focus'], ['now', 'Right away'], ['session', 'End of session']]} />
        <Segmented label="Daily review limit" value={prefs.dailyReviews} set={(v) => set({ dailyReviews: v })}
          options={[[20, '20 cards'], [50, '50 cards'], [100, '100 cards'], [200, '200 cards']]} />
      </div>
      <p className="section-label">Alarm <span>· one ringtone when focus starts, a break starts and the session ends · tap to hear it</span></p>
      <div className="alarm-picks" role="radiogroup" aria-label="Alarm">
        {alarms.map((a) => {
          const Art = ringtoneIcons[a]
          return (
            <button key={a} role="radio" aria-checked={prefs.alarm === a} className={`alarm-pick ${prefs.alarm === a ? 'on' : ''}`}
              onClick={() => { set({ alarm: a }); previewRing(a) }}>
              <Art size={26} /><span>{a}</span>
            </button>
          )
        })}
      </div>
      <div className="toggles">
        <Toggle label="Focus guard" sub="Pair your phone to study, and restart the interval if you leave the study page, leave the phone's timer or open DearIvy on another device" on={prefs.guardOn} set={(v) => set({ guardOn: v })} />
        <Toggle label="Break reminders" on={prefs.breakAlerts}
          set={(v) => { set({ breakAlerts: v }); if (v) { unlockAudio(); void askToNotify().then(() => setAsked((n) => n + 1)) } }}
          sub={`A notification when a break starts, and a soft chime 30 seconds before focus comes back${notifyNote(prefs.breakAlerts)}`} />
        <Toggle label="Review reminders" on={prefs.reviewReminders}
          set={(v) => { set({ reviewReminders: v }); if (v) void askToNotify().then(() => setAsked((n) => n + 1)) }}
          sub={`Once a day, when you have cards due${notifyNote(prefs.reviewReminders)}`} />
        {prefs.reviewReminders && (
          <Segmented label="Remind me at" value={prefs.reminderAt} set={(v) => set({ reminderAt: v })} options={reminderTimes.map((t) => [t, t])} />
        )}
        <StudyReminders list={prefs.studyReminders} set={(studyReminders) => set({ studyReminders })}
          onTurnOn={() => { unlockAudio(); void askToNotify().then(() => setAsked((n) => n + 1)) }} />
        <Toggle label="Mute notifications during focus" on={prefs.muteNotifs} set={(v) => set({ muteNotifs: v })}
          sub={quiet === 'web' ? 'Works in the desktop app. On a phone, turn on Do Not Disturb yourself.' : isMac() ? 'Turns on a Focus while the timer runs, and off again after' : 'Hides notification pop-ups while the timer runs, then brings them back'} />
        {prefs.muteNotifs && quiet === 'needs-setup' && (
          <div className="setup-note" role="note">
            <strong>One-time setup on Mac</strong>
            <ol>
              <li>Open the <b>Shortcuts</b> app and make a new shortcut called <b>DearIvy Quiet On</b>.</li>
              <li>Add the action <b>Set Focus</b>, choose <b>Do Not Disturb</b>, and set it to <b>Turn On</b>.</li>
              <li>Make a second shortcut called <b>DearIvy Quiet Off</b> with Set Focus set to <b>Turn Off</b>.</li>
            </ol>
            <small>Apple doesn’t let apps switch Focus directly, so DearIvy runs these two shortcuts for you.</small>
          </div>
        )}
        <div className="toggle-row site-row">
          <div><span>Phone link</span><small>The address phones open when they scan your code. Change it if you get your own domain.</small></div>
          <input className="site-input" type="url" inputMode="url" placeholder={phoneSite(null)} defaultValue={prefs.phoneSite ?? ''}
            onBlur={(e) => { const v = e.target.value.trim(); set({ phoneSite: /^https:\/\//.test(v) ? v : null }) }} aria-label="Phone link" />
        </div>
        <Toggle label="Music during breaks" sub="Keep focus sounds playing when the timer is on a break" on={prefs.musicInBreaks} set={(v) => set({ musicInBreaks: v })} />
        <Toggle label="Daily motivation" sub="Show Ivy’s quote card. When it’s hidden, a small button brings it back." on={prefs.showQuote} set={(v) => set({ showQuote: v })} />
        <Toggle label="Splash screen" sub="Show Ivy growing in when DearIvy opens" on={prefs.splash} set={(v) => set({ splash: v })} />
        <SpotifyRow url={prefs.spotifyUrl} set={(spotifyUrl) => set({ spotifyUrl })} />
      </div>
    </div>
  )
}
