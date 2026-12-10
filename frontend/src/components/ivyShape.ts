/**
 * Drawing data for English ivy (Hedera helix) climbing round the timer: tapering woody stems with alternate,
 * five-lobed leaves on stalks, small bright leaves near the growing tip and larger dark ones further back,
 * a few short side shoots, and the fine aerial roots ivy uses to cling.
 */
export interface IvyLeaf { x: number; y: number; deg: number; size: number; color: string; at: number; px: number; py: number }
export interface IvySeg { d: string; width: number; at: number; dur: number }
export interface IvyRoot { d: string; at: number }
export interface IvyPlant { segs: IvySeg[]; leaves: IvyLeaf[]; roots: IvyRoot[]; duration: number }

// A small seeded random source, so the same clock always grows the same plant.
function rng(seed: number) {
  let s = seed >>> 0
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32 }
}
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
function mix(a: string, b: string, t: number) {
  const p = (h: string, i: number) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16)
  return '#' + [0, 1, 2].map((i) => Math.round(lerp(p(a, i), p(b, i), t)).toString(16).padStart(2, '0')).join('')
}
const OLD = '#2d6b40', MID = '#4f9152', YOUNG = '#a9d27a'
const leafColor = (age: number) => (age > 0.5 ? mix(MID, OLD, (age - 0.5) * 2) : mix(YOUNG, MID, age * 2)) // age 0 = newest

/** One ivy leaf, stalk at 0,0, pointing up (−y), about 20 units long: five pointed lobes and a heart-shaped base. */
export const LEAF = (() => {
  const pt = (deg: number, r: number) => { const a = (deg * Math.PI) / 180; return [Math.sin(a) * r, -6 - Math.cos(a) * r] }
  // tips and the notches between them, going round from the base notch
  const ring: [number, number, boolean][] = [[180, 3.4, false], [-124, 9.6, true], [-94, 7.4, false], [-60, 12.2, true], [-30, 9.6, false], [0, 15.6, true],
    [30, 9.6, false], [60, 12.2, true], [94, 7.4, false], [124, 9.6, true], [180, 3.4, false]]
  const pts = ring.map(([d, r, tip]) => ({ p: pt(d, r), tip }))
  let d = `M${pts[0].p[0].toFixed(2)} ${pts[0].p[1].toFixed(2)}`
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1].p, b = pts[i].p
    // lobe edges bow outwards; the edge into a notch dips in a little
    const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2 + 6
    const ox = mx, oy = my - 6
    const len = Math.hypot(ox, oy + 6) || 1
    const bow = pts[i].tip ? 2.2 : 1.6
    d += ` Q${(ox + (ox / len) * bow).toFixed(2)} ${(oy + ((oy + 6) / len) * bow).toFixed(2)} ${b[0].toFixed(2)} ${b[1].toFixed(2)}`
  }
  const veins = ring.filter((r) => r[2]).map(([deg, r]) => { const [x, y] = pt(deg, r * 0.78); return `M0 -3.2L${x.toFixed(2)} ${y.toFixed(2)}` }).join('')
  return { d: d + 'Z', veins }
})()

interface Opts { w: number; h: number; round: boolean; seed?: number; duration?: number }

/** Grows two stems from the bottom of the clock, one round each side, the left one reaching a little further. */
export function growIvy({ w, h, round, seed = 7, duration = 3.2 }: Opts): IvyPlant {
  const rand = rng(seed)
  const cx = w / 2, cy = h / 2
  const rx = round ? cx - 5 : cx + 8, ry = round ? cy - 5 : cy + 8
  const scale = Math.max(0.75, Math.min(1.25, Math.min(w, h) / 300))
  const segs: IvySeg[] = [], leaves: IvyLeaf[] = [], roots: IvyRoot[] = []

  const stem = (start: number, sweep: number, delay: number, dur: number, wob: number, phase: number, w0: number, w1: number, n: number, rOff = 0) => {
    const pts: { x: number; y: number; a: number; nx: number; ny: number }[] = []
    for (let i = 0; i <= n; i++) {
      const t = i / n
      const a = start + sweep * t
      const k = 1 + (Math.sin(t * 9 + phase) * wob + Math.sin(t * 23 + phase * 2) * wob * 0.35 + rOff) / Math.min(rx, ry)
      // a circle round the ring clocks; round the box-shaped ones, a squarer curve that hugs their edges
      const c = Math.cos(a), sn = Math.sin(a), e = round ? 1 : 0.4
      const x = cx + Math.sign(c) * Math.abs(c) ** e * rx * k, y = cy + Math.sign(sn) * Math.abs(sn) ** e * ry * k
      const nx0 = Math.cos(a) / rx, ny0 = Math.sin(a) / ry, nl = Math.hypot(nx0, ny0)
      pts.push({ x, y, a, nx: nx0 / nl, ny: ny0 / nl })
    }
    for (let i = 0; i < n; i++) {
      const p = pts[i], q = pts[i + 1], m = pts[Math.min(n, i + 2)]
      segs.push({ d: `M${p.x.toFixed(1)} ${p.y.toFixed(1)}Q${q.x.toFixed(1)} ${q.y.toFixed(1)} ${((q.x + m.x) / 2).toFixed(1)} ${((q.y + m.y) / 2).toFixed(1)}`,
        width: lerp(w0, w1, i / n) * scale, at: delay + (i / n) * dur, dur: dur / n + 0.02 })
    }
    return pts
  }

  const climb = (side: 1 | -1, reach: number, delay: number, phase: number) => {
    const n = 40
    const sweep = side * Math.PI * reach
    const start = Math.PI / 2 + side * 0.18
    const dur = duration * 0.78
    const pts = stem(start, sweep, delay, dur, 4.5 * scale, phase, 3.4, 0.9, n)
    // nodes: alternate leaves, bigger and darker further from the tip
    let out = rand() < 0.5 ? 1 : -1
    for (let i = 2; i <= n; i += 2 + (rand() < 0.35 ? 1 : 0)) {
      const p = pts[i], t = i / n
      const age = 1 - t
      const at = delay + t * dur
      out = -out
      const tx = -p.ny * side, ty = p.nx * side // the way the stem grows
      const lean = out * (0.9 + rand() * 0.5)
      // stalks point out to the side, a little forwards; round the box-shaped clocks the inner leaves lie along the
      // stem instead, so they don't cover the digits
      const n0 = out === -1 && !round ? 0.3 : out * 0.95, f0 = out === -1 && !round ? 0.95 : 0.55
      const dx = p.nx * n0 + tx * f0, dy = p.ny * n0 + ty * f0
      const stalk = (5 + rand() * 4) * scale * lerp(0.5, 1, age)
      const px = p.x + dx * stalk, py = p.y + dy * stalk
      const deg = (Math.atan2(dy, dx) * 180) / Math.PI + 90 + (rand() - 0.5) * 30 + lean * 8
      const size = lerp(0.45, 1.55, Math.pow(age, 0.8)) * (0.85 + rand() * 0.3) * scale
       // keep big leaves off the clock face
      leaves.push({ x: px, y: py, deg, size, color: leafColor(age * (0.85 + rand() * 0.3)), at: at + 0.12, px: p.x, py: p.y })
      // aerial roots on the side that clings to the clock
      if (age > 0.25 && rand() < 0.8) {
        const rr: string[] = []
        for (let j = 0; j < 3; j++) {
          const ox = (rand() - 0.5) * 4 * scale, l = (3 + rand() * 3) * scale
          rr.push(`M${(p.x + ox).toFixed(1)} ${(p.y).toFixed(1)}l${(-p.nx * l + (rand() - 0.5) * 2).toFixed(1)} ${(-p.ny * l + (rand() - 0.5) * 2).toFixed(1)}`)
        }
        roots.push({ d: rr.join(''), at })
      }
    }
    // two short side shoots from the older part of the stem
    for (const f of [0.28, 0.55]) {
      const i = Math.round(f * n), p = pts[i]
      const at = delay + f * dur + 0.3
      const dir = (i % 4 === 0 ? 1 : -1) * (round ? 1 : 1)
      const bx = p.nx * dir, by = p.ny * dir
      const tx = -p.ny * side, ty = p.nx * side
      const L = 22 * scale
      const ex = p.x + (bx * 0.8 + tx * 0.6) * L, ey = p.y + (by * 0.8 + ty * 0.6) * L
      const c1x = p.x + tx * L * 0.5, c1y = p.y + ty * L * 0.5
      segs.push({ d: `M${p.x.toFixed(1)} ${p.y.toFixed(1)}Q${c1x.toFixed(1)} ${c1y.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}`, width: 1.3 * scale, at, dur: 0.5 })
      const sdx = ex - c1x, sdy = ey - c1y
      for (const [u, s] of [[0.55, 0.75], [1, 0.5]] as const) {
        const lx = lerp(c1x, ex, u), ly = lerp(c1y, ey, u)
        const deg = (Math.atan2(sdy, sdx) * 180) / Math.PI + 90 + (u === 1 ? 0 : 60 * dir * side)
        leaves.push({ x: lx, y: ly, deg, size: s * scale, color: leafColor(u === 1 ? 0.05 : 0.35), at: at + u * 0.45, px: lx, py: ly })
      }
    }
  }
  climb(-1, 1.02, 0, 0.6) // up the left side and just over the top
  climb(1, 0.8, 0.25, 2.1) // up the right side
  return { segs, leaves, roots, duration }
}
