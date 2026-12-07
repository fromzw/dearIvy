import { useEffect, useMemo, useState } from 'react'
import { IvyMark } from '../components/IvyMark'
import { fmt } from '../components/TimerRing'

/** A QR-like pattern for the mock. The real one encodes a one-time pairing token (DEVICE_PAIRING). */
function FakeQr({ seed }: { seed: number }) {
  const n = 25
  const cells = useMemo(() => {
    let s = seed
    const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff)
    const out: [number, number][] = []
    const finder = (x: number, y: number) => [[0, 0], [n - 7, 0], [0, n - 7]].some(([fx, fy]) => x >= fx && x < fx + 7 && y >= fy && y < fy + 7)
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      if (finder(x, y)) {
        const [fx, fy] = x < 7 && y < 7 ? [0, 0] : x >= n - 7 ? [n - 7, 0] : [0, n - 7]
        const dx = x - fx, dy = y - fy
        const ring = dx === 0 || dy === 0 || dx === 6 || dy === 6
        const core = dx >= 2 && dx <= 4 && dy >= 2 && dy <= 4
        if (ring || core) out.push([x, y])
      } else if (rnd() > 0.52) out.push([x, y])
    }
    return out
  }, [seed])
  return (
    <svg className="qr" viewBox={`-2 -2 ${n + 4} ${n + 4}`} role="img" aria-label="Pairing QR code">
      <rect x="-2" y="-2" width={n + 4} height={n + 4} fill="#fff" rx="1.5" />
      {cells.map(([x, y]) => <rect key={`${x}-${y}`} x={x} y={y} width="1.02" height="1.02" fill="#111" />)}
    </svg>
  )
}

/** Phone focus mode (Figure 4.9a and b): pair by one-time QR code; the phone then shows a full-screen focus timer. */
export function PhoneFocus({ remaining, label }: { remaining: number; label: string }) {
  const [seed, setSeed] = useState(7)
  const [left, setLeft] = useState(120)
  const [paired, setPaired] = useState(false)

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
            <p className="muted">Leaving the focus screen on your phone now resets the interval, just like leaving this page.</p>
            <button className="btn btn-ghost" onClick={() => { setPaired(false); setLeft(120); setSeed(seed + 1) }}>Unpair phone</button>
          </>
        ) : (
          <>
            <p>Scan with your phone camera to lock your phone for this focus interval.</p>
            <FakeQr seed={seed} />
            <p className="muted small">Code expires in {fmt(left).replace(/^0/, '')} · works once</p>
            <button className="btn btn-ghost sm" onClick={() => setPaired(true)}>Simulate a scan</button>
          </>
        )}
        <p className="tip">Tip: turn on Do Not Disturb as well. A web page can’t silence other apps.</p>
      </div>
      <div className="phone" aria-label="Phone focus screen preview">
        <p>Phone locked for focus</p>
        <div className="phone-ring">
          <strong className="display">{fmt(remaining)}</strong>
          <small>{label}</small>
        </div>
        <p className="muted small">Keep this screen open. Leaving it resets your focus interval.</p>
        <span className="phone-ivy"><IvyMark size={22} /></span>
        <small className="muted">{paired ? 'Paired with laptop' : 'Preview'}</small>
      </div>
    </div>
  )
}
