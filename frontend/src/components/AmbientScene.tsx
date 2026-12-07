import { useEffect, useRef } from 'react'
import type { Scene } from '../prefs'

interface P { x: number; y: number; r: number; v: number; a: number; p: number }

/**
 * Animated scenes for Ambient mode only (Section 4.2.5): Rain, Starry night, Fireflies, Snow.
 * Drawn on one canvas; under reduced motion a single still frame is drawn instead.
 */
export function AmbientScene({ scene }: { scene: Scene }) {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current
    if (!canvas || scene === 'Plain') return
    const ctx = canvas.getContext('2d')!
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let w = 0, h = 0, raf = 0
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const resize = () => {
      w = canvas.clientWidth; h = canvas.clientHeight
      canvas.width = w * dpr; canvas.height = h * dpr
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    resize()
    const count = { Rain: 140, 'Starry night': 220, Fireflies: 36, Snow: 160 }[scene]
    const rand = (a: number, b: number) => a + Math.random() * (b - a)
    const ps: P[] = Array.from({ length: count }, () => ({
      x: rand(0, w), y: rand(0, h), r: rand(0.4, 1), v: rand(0.6, 1), a: rand(0, Math.PI * 2), p: rand(0, Math.PI * 2),
    }))

    const frame = (t: number) => {
      ctx.clearRect(0, 0, w, h)
      for (const q of ps) {
        if (scene === 'Rain') {
          const len = 14 + q.r * 22
          ctx.strokeStyle = `rgba(190, 215, 230, ${0.12 + q.r * 0.25})`
          ctx.lineWidth = 0.6 + q.r * 0.6
          ctx.beginPath(); ctx.moveTo(q.x, q.y); ctx.lineTo(q.x - 1, q.y + len); ctx.stroke()
          if (!still) { q.y += 7 + q.v * 9; if (q.y > h) { q.y = -len; q.x = rand(0, w) } }
        } else if (scene === 'Starry night') {
          const tw = still ? 0.7 : 0.45 + 0.55 * Math.abs(Math.sin(t / (1400 + q.v * 1800) + q.p))
          ctx.fillStyle = `rgba(235, 240, 255, ${tw * (0.25 + q.r * 0.6)})`
          ctx.beginPath(); ctx.arc(q.x, q.y, q.r * 1.3, 0, Math.PI * 2); ctx.fill()
          if (!still) { q.x += 0.02 * q.v; if (q.x > w) q.x = 0 }
        } else if (scene === 'Fireflies') {
          const glow = still ? 0.7 : 0.25 + 0.75 * Math.max(0, Math.sin(t / 900 + q.p))
          const g = ctx.createRadialGradient(q.x, q.y, 0, q.x, q.y, 10 + q.r * 8)
          g.addColorStop(0, `rgba(236, 240, 160, ${glow})`); g.addColorStop(1, 'rgba(236, 240, 160, 0)')
          ctx.fillStyle = g
          ctx.beginPath(); ctx.arc(q.x, q.y, 10 + q.r * 8, 0, Math.PI * 2); ctx.fill()
          if (!still) {
            q.a += rand(-0.08, 0.08)
            q.x = (q.x + Math.cos(q.a) * 0.35 * q.v + w) % w
            q.y = (q.y + Math.sin(q.a) * 0.35 * q.v + h) % h
          }
        } else {
          ctx.fillStyle = `rgba(245, 248, 252, ${0.35 + q.r * 0.5})`
          ctx.beginPath(); ctx.arc(q.x, q.y, 0.8 + q.r * 2.2, 0, Math.PI * 2); ctx.fill()
          if (!still) {
            q.y += 0.4 + q.v * 0.9
            q.x += Math.sin(t / 1600 + q.p) * 0.35
            if (q.y > h + 4) { q.y = -4; q.x = rand(0, w) }
          }
        }
      }
      if (!still) raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    window.addEventListener('resize', resize)
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', resize) }
  }, [scene])

  return <canvas ref={ref} className="scene-canvas" aria-hidden="true" />
}
