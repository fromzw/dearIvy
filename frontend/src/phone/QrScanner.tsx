import { useEffect, useRef, useState } from 'react'
import jsQR from 'jsqr'

type Status = 'starting' | 'scanning' | 'denied' | 'unavailable'

/**
 * Live camera viewfinder that reads QR codes. Uses the browser's own BarcodeDetector where it has one,
 * otherwise decodes frames with jsQR. Calls onCode with every decoded string until unmounted.
 */
export function QrScanner({ onCode }: { onCode: (text: string) => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const [status, setStatus] = useState<Status>('starting')
  const cb = useRef(onCode)
  cb.current = onCode

  useEffect(() => {
    let stream: MediaStream | null = null
    let timer = 0
    let stopped = false
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    type Detector = { detect: (v: HTMLVideoElement) => Promise<{ rawValue: string }[]> }
    const BD = (window as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => Detector }).BarcodeDetector
    const detector = BD ? new BD({ formats: ['qr_code'] }) : null

    const tick = async () => {
      const v = video.current
      if (stopped || !v || v.readyState < 2) { timer = window.setTimeout(tick, 200); return }
      try {
        if (detector) {
          const found = await detector.detect(v)
          if (found[0]) cb.current(found[0].rawValue)
        } else if (ctx) {
          const w = 480, h = Math.round((v.videoHeight / v.videoWidth) * 480) || 360
          canvas.width = w; canvas.height = h
          ctx.drawImage(v, 0, 0, w, h)
          const code = jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'dontInvert' })
          if (code) cb.current(code.data)
        }
      } catch { /* a frame that fails to decode is skipped */ }
      if (!stopped) timer = window.setTimeout(tick, 180)
    }

    if (!navigator.mediaDevices?.getUserMedia) { setStatus('unavailable'); return }
    navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false })
      .then((s) => {
        if (stopped) { s.getTracks().forEach((t) => t.stop()); return }
        stream = s
        if (video.current) { video.current.srcObject = s; void video.current.play() }
        setStatus('scanning')
        tick()
      })
      .catch((e: Error) => setStatus(e.name === 'NotAllowedError' ? 'denied' : 'unavailable'))

    return () => { stopped = true; window.clearTimeout(timer); stream?.getTracks().forEach((t) => t.stop()) }
  }, [])

  return (
    <div className={`scanner s-${status}`}>
      <video ref={video} playsInline muted />
      <span className="scan-corners" aria-hidden="true"><i /><i /><i /><i /></span>
      {status === 'scanning' && <span className="scan-line" aria-hidden="true" />}
      {status === 'denied' && <p className="scan-msg">Camera access is off. Allow the camera for DearIvy in your phone’s settings, then reopen this page.</p>}
      {status === 'unavailable' && <p className="scan-msg">No camera available here.</p>}
    </div>
  )
}
