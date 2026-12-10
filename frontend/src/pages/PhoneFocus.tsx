import { useEffect, useMemo, useState } from 'react'
import QRCode from 'qrcode'
import { pairLink, pairPayload, phoneSite } from '../phone/pairing'
import type { Remembered } from '../phone/remember'
import { fmt } from '../components/TimerRing'

/** A real QR code carrying the timer, so the phone can count down by itself with no server. */
function PairQr({ text }: { text: string }) {
  const [svg, setSvg] = useState('')
  useEffect(() => {
    let live = true
    QRCode.toString(text, { type: 'svg', margin: 2, errorCorrectionLevel: 'M', color: { dark: '#111111', light: '#ffffff' } })
      .then((out) => { if (live) setSvg(out) })
    return () => { live = false }
  }, [text])
  return <div className="qr" role="img" aria-label="Pairing QR code" dangerouslySetInnerHTML={{ __html: svg }} />
}

/**
 * Phone focus mode (Figure 4.9a and b): pair by one-time QR code; the phone then shows a full-screen focus timer.
 * The laptop makes each code (its own channel and expiry) and replaces it when it runs out or the phone leaves.
 */
export function PhoneFocus({ remaining, label, running, onBreak, site, code, paired, onUnpair, remembered, currentKey, onRemember, onForget, guardOn = true }: {
  remaining: number; label: string; running: boolean; onBreak: boolean; site?: string | null
  code: { channel: string; expires: number }; paired: boolean; onUnpair: () => void
  remembered: Remembered[]; currentKey: string | null; onRemember: () => void; onForget: (key: string) => void
  guardOn?: boolean
}) {
  // Re-made when the code is replaced or the timer starts or stops; a running timer is sent as its end time.
  const payload = useMemo(() => pairLink(pairPayload({ remaining, running, onBreak, label }, code), phoneSite(site)),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [code, running, onBreak, site])

  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    if (paired) return
    const id = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [paired])
  const left = Math.max(0, Math.ceil((code.expires - now) / 1000))
  const [asked, setAsked] = useState(false)
  useEffect(() => {
    if (!asked) return
    const t = window.setTimeout(() => setAsked(false), 8000) // the phone didn't answer: let the student try again
    return () => window.clearTimeout(t)
  }, [asked, currentKey])

  const list = remembered.length > 0 && (
    <div className="remembered">
      <p className="muted small">Remembered phones reconnect without a code when you open DearIvy on them.</p>
      <ul>
        {remembered.map((r) => (
          <li key={r.key}>
            <span>{r.name}{r.key === currentKey ? ' · paired now' : ''} <span className="muted">· since {new Date(r.added).toLocaleDateString()}</span></span>
            <button className="btn btn-ghost sm" onClick={() => onForget(r.key)}>Forget</button>
          </li>
        ))}
      </ul>
    </div>
  )

  return (
    <div className="phone-page">
      <div className="pair">
        {paired ? (
          <>
            <p className="pair-ok display">Phone paired</p>
            <p className="muted">{guardOn
              ? 'Leaving the focus screen on your phone now resets the interval here and on the phone, just like leaving this page.'
              : 'Your phone shows the same timer. The Focus guard is off, so leaving either screen doesn’t reset it.'}</p>
            <div className="pair-actions">
              {!currentKey && <button className="btn btn-ghost" disabled={asked} onClick={() => { setAsked(true); onRemember() }}>{asked ? 'Remembering…' : 'Remember this phone'}</button>}
              <button className="btn btn-ghost" onClick={onUnpair}>Unpair phone</button>
            </div>
          </>
        ) : (
          <>
            <p>Point your phone’s camera at this code and tap the link. Your phone opens straight into a full-screen timer for this interval.</p>
            <PairQr text={payload} />
            <p className="muted small">New code in {fmt(left).replace(/^0/, '')} · works once</p>
          </>
        )}
        {list}
        <p className="tip">Tip: turn on Do Not Disturb as well. A web page can’t silence other apps.</p>
      </div>
      <div className="phone landscape" aria-label="Phone focus screen preview">
        <span className="pt-phase">{onBreak ? 'Break' : 'Focus'}</span>
        <strong className="display">{fmt(remaining)}</strong>
      </div>
    </div>
  )
}
