import { useEffect, useMemo, useState } from 'react'
import QRCode from 'qrcode'
import { pairLink, phoneSite } from '../phone/pairing'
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

/** Phone focus mode (Figure 4.9a and b): pair by one-time QR code; the phone then shows a full-screen focus timer. */
export function PhoneFocus({ remaining, label, running, onBreak, site, channel, paired, setPaired, onUnpair }: {
  remaining: number; label: string; running: boolean; onBreak: boolean; site?: string | null
  channel: string; paired: boolean; setPaired: (p: boolean) => void; onUnpair: () => void
}) {
  const [seed, setSeed] = useState(7)
  const [left, setLeft] = useState(120)
  // Re-made when the code refreshes or the timer starts or stops; a running timer is sent as its end time.
  const payload = useMemo(() => pairLink({
    phase: onBreak ? 'break' : 'focus', end: running ? Date.now() + remaining * 1000 : 0, seconds: remaining, label, channel,
  }, phoneSite(site)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  ), [seed, running, onBreak, site, channel])

  useEffect(() => {
    if (paired) return
    const id = window.setInterval(() => setLeft((l) => {
      if (l <= 1) { setSeed((s) => s + 1); return 120 }
      return l - 1
    }), 1000)
    return () => window.clearInterval(id)
  }, [paired])

  return (
    <div className="phone-page">
      <div className="pair">
        {paired ? (
          <>
            <p className="pair-ok display">Phone paired</p>
            <p className="muted">Leaving the focus screen on your phone now resets the interval here and on the phone, just like leaving this page.</p>
            <button className="btn btn-ghost" onClick={() => { onUnpair(); setLeft(120); setSeed(seed + 1) }}>Unpair phone</button>
          </>
        ) : (
          <>
            <p>Point your phone’s camera at this code and tap the link. Your phone opens straight into a full-screen timer for this interval.</p>
            <PairQr text={payload} />
            <p className="muted small">Code expires in {fmt(left).replace(/^0/, '')} · works once</p>
            <button className="btn btn-ghost sm" onClick={() => setPaired(true)}>Simulate a scan</button>
          </>
        )}
        <p className="tip">Tip: turn on Do Not Disturb as well. A web page can’t silence other apps.</p>
      </div>
      <div className="phone landscape" aria-label="Phone focus screen preview">
        <span className="pt-phase">{onBreak ? 'Break' : 'Focus'}</span>
        <strong className="display">{fmt(remaining)}</strong>
      </div>
    </div>
  )
}
