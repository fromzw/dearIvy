import { backgrounds, scenes, themes, type Background, type CardTiming, type Prefs, type Scene, type Theme } from '../prefs'

const bgHint: Record<Background, string> = {
  Chrome: 'default',
  Sage: '', Ocean: '', Dusk: '', Lavender: '', Graphite: '',
}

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

/** Settings (Figure 4.8): backgrounds, scenes, theme colours, timer, card timing and switches. */
export function Settings({ prefs, set }: { prefs: Prefs; set: (p: Partial<Prefs>) => void }) {
  return (
    <div className="settings">
      <p className="section-label">Focus background <span>· slow, calm gradients for Focus and Review</span></p>
      <div className="tiles">
        {backgrounds.map((b) => (
          <button key={b} className={`tile-pick bgt-${b.toLowerCase()} ${prefs.bg === b ? 'on' : ''}`} aria-pressed={prefs.bg === b} onClick={() => set({ bg: b as Background })}>
            <span>{b}</span>{bgHint[b] && <small>{bgHint[b]}</small>}
          </button>
        ))}
      </div>
      <p className="section-label">Ambient scene <span>· animated, for casual study only</span></p>
      <div className="tiles five">
        {scenes.map((s) => (
          <button key={s} className={`tile-pick sct-${s.split(' ')[0].toLowerCase()} ${prefs.scene === s ? 'on' : ''}`} aria-pressed={prefs.scene === s} onClick={() => set({ scene: s as Scene })}>
            <span>{s}</span>
          </button>
        ))}
      </div>
      <p className="section-label">Theme colour</p>
      <div className="theme-pills">
        {(Object.keys(themes) as Theme[]).map((t) => (
          <button key={t} className={`pill ${prefs.theme === t ? 'on' : ''}`} aria-pressed={prefs.theme === t} onClick={() => set({ theme: t })}>
            <span className="dot" style={{ background: themes[t].light }} />{t}
          </button>
        ))}
      </div>
      <div className="seg-row">
        <Segmented label="Focus length" value={prefs.focusMin} set={(v) => set({ focusMin: v })}
          options={[[15, '15 min'], [25, '25 min'], [45, '45 min'], [60, '60 min']]} />
        <Segmented<CardTiming> label="Show study cards" value={prefs.cardTiming} set={(v) => set({ cardTiming: v })}
          options={[['after', 'After focus'], ['now', 'Right away'], ['session', 'End of session']]} />
      </div>
      <div className="toggles">
        <Toggle label="Reduce transparency" sub="Solid panels instead of glass, for easier reading" on={prefs.reduceTransparency} set={(v) => set({ reduceTransparency: v })} />
        <Toggle label="Focus guard" sub="Restart the interval if you leave the study page" on={prefs.guardOn} set={(v) => set({ guardOn: v })} />
        <Toggle label="Music during breaks" sub="Keep focus sounds playing when the timer is on a break" on={prefs.musicInBreaks} set={(v) => set({ musicInBreaks: v })} />
        <div className="toggle-row">
          <div><span>Spotify</span><small>{prefs.spotify ? 'Connected · Premium · playing inside DearIvy' : 'Play your own playlist inside DearIvy (Premium only)'}</small></div>
          <button className={`btn ${prefs.spotify ? 'btn-ghost' : 'btn-accent'} sm`} onClick={() => set({ spotify: !prefs.spotify })}>{prefs.spotify ? 'Disconnect' : 'Connect'}</button>
        </div>
      </div>
    </div>
  )
}
