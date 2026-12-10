/**
 * Drawing data for English ivy (Hedera helix) climbing round the timer: tapering woody stems with alternate,
 * five-lobed leaves on stalks, small bright leaves near the growing tip and larger dark ones further back,
 * a few short side shoots, and the fine aerial roots ivy uses to cling.
 */
export interface IvyLeaf { x: number; y: number; deg: number; size: number; color: string; at: number; px: number; py: number; strand?: number }
export interface IvySeg { d: string; width: number; at: number; dur: number; strand?: number }
export interface IvyRoot { d: string; at: number }
/** A hanging strand's anchor, so the strand can sway from it once grown. */
export interface IvyStrand { x: number; y: number; at: number }
/** A cluster of ripe ivy berries, or a ribbon bow, pinned where garland swags meet. */
export interface IvyBerry { x: number; y: number; r: number; at: number }
export interface IvyBow { x: number; y: number; size: number; at: number }
export interface IvyPlant { segs: IvySeg[]; leaves: IvyLeaf[]; roots: IvyRoot[]; strands: IvyStrand[]; berries: IvyBerry[]; bows: IvyBow[]; duration: number }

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

/** How the ivy grows round the clock. */
export type IvyStyle = 'climb' | 'wreath' | 'drape' | 'corners' | 'curtain' | 'cascade' | 'shelf'
  | 'swag' | 'swag-double' | 'swag-berry' | 'swag-round' | 'swag-bow' | 'swag-drift'
export const ivyStyles: IvyStyle[] = ['climb', 'wreath', 'drape', 'corners', 'curtain', 'cascade', 'shelf',
  'swag', 'swag-double', 'swag-berry', 'swag-round', 'swag-bow', 'swag-drift']

interface Opts { w: number; h: number; round: boolean; style?: IvyStyle; seed?: number; duration?: number }
type Pt = { x: number; y: number }

/**
 * climb: two stems from the bottom of the clock, one round each side.
 * wreath: one stem all the way round from the bottom, closing into a wreath.
 * drape: a stem along the top with strands hanging down the sides, which sway gently once grown.
 * corners: ivy creeps in from two corners and curls over the clock's edge.
 */
export function growIvy({ w, h, round, style = 'climb', seed = 7, duration = 3.2 }: Opts): IvyPlant {
  const rand = rng(seed)
  const cx = w / 2, cy = h / 2
  const rx = round ? cx - 5 : cx + 8, ry = round ? cy - 5 : cy + 8
  const scale = Math.max(0.75, Math.min(1.25, Math.min(w, h) / 300))
  const segs: IvySeg[] = [], leaves: IvyLeaf[] = [], roots: IvyRoot[] = [], strands: IvyStrand[] = [], berries: IvyBerry[] = [], bows: IvyBow[] = []

  // A point on the clock's outline at angle a (a circle, or a squarer curve round the box-shaped clocks), pushed out by k.
  const rim = (a: number, k = 1): Pt => {
    const c = Math.cos(a), sn = Math.sin(a), e = round ? 1 : 0.4
    return { x: cx + Math.sign(c) * Math.abs(c) ** e * rx * k, y: cy + Math.sign(sn) * Math.abs(sn) ** e * ry * k }
  }
  const wobble = (t: number, phase: number, amt: number) => 1 + (Math.sin(t * 9 + phase) * amt + Math.sin(t * 23 + phase * 2) * amt * 0.35) / Math.min(rx, ry)
  const around = (start: number, sweep: number, phase: number, n = 40) =>
    Array.from({ length: n + 1 }, (_, i) => rim(start + sweep * (i / n), wobble(i / n, phase, 4.5 * scale)))

  /**
   * Draws a stem along pts with tapering segments, alternate leaves on stalks (small and bright near the tip),
   * and aerial roots on the side facing the clock. hang: leaves droop as on a hanging strand.
   */
  const stem = (pts: Pt[], delay: number, dur: number, o: { w0?: number; w1?: number; big?: number; hang?: boolean; strand?: number; every?: number } = {}) => {
    const n = pts.length - 1
    const { w0 = 3.4, w1 = 0.9, big = 1.55, hang = false, strand, every = 2 } = o
    for (let i = 0; i < n; i++) {
      const p = pts[i], q = pts[i + 1], m = pts[Math.min(n, i + 2)]
      segs.push({ d: `M${p.x.toFixed(1)} ${p.y.toFixed(1)}Q${q.x.toFixed(1)} ${q.y.toFixed(1)} ${((q.x + m.x) / 2).toFixed(1)} ${((q.y + m.y) / 2).toFixed(1)}`,
        width: lerp(w0, w1, i / n) * scale, at: delay + (i / n) * dur, dur: dur / n + 0.02, strand })
    }
    let side = rand() < 0.5 ? 1 : -1
    for (let i = 2; i <= n; i += every + (rand() < 0.35 ? 1 : 0)) {
      const p = pts[i], prev = pts[i - 1]
      const t = i / n, age = 1 - t, at = delay + t * dur
      side = -side
      const tl = Math.hypot(p.x - prev.x, p.y - prev.y) || 1
      const tx = (p.x - prev.x) / tl, ty = (p.y - prev.y) / tl // the way the stem grows
      let nx = -ty * side, ny = tx * side // one side of the stem or the other
      const inward = (cx - p.x) * nx + (cy - p.y) * ny > 0
      let fwd = 0.55
      if (inward && !round) { fwd = 1.6 } // round the box-shaped clocks inner leaves lie along the stem, off the digits
      if (hang) { nx = nx * 0.7; ny = ny * 0.7 + 0.6 } // hanging leaves droop
      const dx = nx * 0.95 + tx * fwd, dy = ny * 0.95 + ty * fwd
      const dl = Math.hypot(dx, dy) || 1
      const stalk = (5 + rand() * 4) * scale * lerp(0.5, 1, age)
      const px = p.x + (dx / dl) * stalk, py = p.y + (dy / dl) * stalk
      const deg = (Math.atan2(dy, dx) * 180) / Math.PI + 90 + (rand() - 0.5) * 30
      const size = lerp(0.45, big, Math.pow(age, 0.8)) * (0.85 + rand() * 0.3) * scale
      leaves.push({ x: px, y: py, deg, size, color: leafColor(age * (0.85 + rand() * 0.3)), at: at + 0.12, px: p.x, py: p.y, strand })
      // aerial roots on the side that clings to the clock
      if (!hang && age > 0.25 && rand() < 0.8) {
        const cl = Math.hypot(cx - p.x, cy - p.y) || 1, ix = (cx - p.x) / cl, iy = (cy - p.y) / cl
        const rr: string[] = []
        for (let j = 0; j < 3; j++) {
          const ox = (rand() - 0.5) * 4 * scale, l = (3 + rand() * 3) * scale
          rr.push(`M${(p.x + ox).toFixed(1)} ${p.y.toFixed(1)}l${(ix * l + (rand() - 0.5) * 2).toFixed(1)} ${(iy * l + (rand() - 0.5) * 2).toFixed(1)}`)
        }
        roots.push({ d: rr.join(''), at })
      }
    }
  }
  /** A short side shoot from p, curving out, with two leaves. */
  const shoot = (p: Pt, dir: Pt, at: number, L = 22) => {
    const l = L * scale
    const ex = p.x + dir.x * l, ey = p.y + dir.y * l
    const c1x = p.x + dir.x * l * 0.3 - dir.y * l * 0.35, c1y = p.y + dir.y * l * 0.3 + dir.x * l * 0.35
    segs.push({ d: `M${p.x.toFixed(1)} ${p.y.toFixed(1)}Q${c1x.toFixed(1)} ${c1y.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}`, width: 1.3 * scale, at, dur: 0.5 })
    for (const [u, sz] of [[0.6, 0.75], [1, 0.5]] as const) {
      const lx = lerp(c1x, ex, u), ly = lerp(c1y, ey, u)
      const deg = (Math.atan2(ey - c1y, ex - c1x) * 180) / Math.PI + 90 + (u === 1 ? 0 : 55)
      leaves.push({ x: lx, y: ly, deg, size: sz * scale, color: leafColor(u === 1 ? 0.05 : 0.35), at: at + u * 0.45, px: lx, py: ly })
    }
  }
  /**
   * A strand hanging from a, len long, that bows out round the clock so it stays off its face (hug), or falls
   * straight (free), then sways from a once grown.
   */
  const hang = (a: Pt, len: number, at: number, dur: number, k: number, o: { hug?: boolean; w0?: number; big?: number } = {}) => {
    const { hug = true, w0 = 1.8, big = 1.1 } = o
    const outward = a.x < cx ? -1 : 1
    const pts: Pt[] = Array.from({ length: 21 }, (_, j) => {
      const t = j / 20
      const y = a.y + t * len
      let x = a.x + Math.sin(t * 6 + k) * 3 * scale
      if (hug && Math.abs(y - cy) < ry + 6) {
        const dy = (y - cy) / (ry + 6)
        const edge = cx + outward * ((rx + 6 * scale) * Math.sqrt(Math.max(0, 1 - dy * dy)))
        x = outward > 0 ? Math.max(x, edge + Math.sin(t * 6 + k) * 3 * scale) : Math.min(x, edge + Math.sin(t * 6 + k) * 3 * scale)
      }
      return { x, y }
    })
    strands.push({ x: a.x, y: a.y, at: at + dur })
    stem(pts, at, dur, { w0, w1: 0.7, big, hang: true, strand: strands.length - 1 })
  }
  /**
   * A garland pinned at n + 1 points round the rim from angle start through sweep, looping in swags between them.
   * down: swags sag with gravity; otherwise they bulge outwards, as scallops. Returns the pins.
   */
  const garland = (start: number, sweep: number, n: number, o: { sag?: number; down?: boolean; delay?: number; dur?: number; w0?: number; big?: number; k?: number; every?: number } = {}) => {
    const { sag = 30, down = true, delay = 0, dur = D * 0.8, w0 = 3, big = 1.3, k = 1, every = 2 } = o
    const pins = around(start, sweep, 0, n).map((p) => rim(Math.atan2((p.y - cy) / ry, (p.x - cx) / rx), k))
    const pts: Pt[] = []
    for (let i = 0; i < n; i++) {
      const p = pins[i], q = pins[i + 1]
      for (let j = 0; j < 8; j++) {
        const t = j / 8, d = Math.sin(t * Math.PI) * sag * scale
        const mx = lerp(p.x, q.x, t), my = lerp(p.y, q.y, t)
        if (down) {
          const ix = cx - mx, il = Math.hypot(ix, cy - my) || 1
          pts.push({ x: mx + (ix / il) * d * 0.15, y: my + d })
        } else {
          const ox = mx - cx, oy = my - cy, ol = Math.hypot(ox, oy) || 1
          pts.push({ x: mx + (ox / ol) * d, y: my + (oy / ol) * d })
        }
      }
    }
    pts.push(pins[n])
    stem(pts, delay, dur, { w0, w1: w0 * 0.66, big, every })
    return pins.map((p, i) => ({ ...p, at: delay + (i / n) * dur }))
  }
  const berry = (p: Pt, at: number) => {
    const m = 7 + Math.floor(rand() * 4)
    for (let i = 0; i < m; i++) {
      const a = rand() * Math.PI * 2, d = (2 + rand() * 5) * scale
      berries.push({ x: p.x + Math.cos(a) * d, y: p.y + 4 * scale + Math.abs(Math.sin(a)) * d, r: (3 + rand() * 1.2) * scale, at: at + 0.2 + i * 0.05 })
    }
  }
  const outFrom = (a: number, k = 1): Pt => ({ x: Math.cos(a) * k, y: Math.sin(a) * k })
  const D = duration * 0.78
  const B = Math.PI / 2 // the bottom of the clock

  if (style === 'climb') {
    const left = around(B - 0.18, -Math.PI * 1.02, 0.6), right = around(B + 0.18, Math.PI * 0.8, 2.1)
    stem(left, 0, D)
    stem(right, 0.25, D)
    shoot(left[11], outFrom(B + 0.9, 1), 0.28 * D + 0.3)
    shoot(right[22], outFrom(-0.1, 1), 0.25 + 0.55 * D + 0.3)
  } else if (style === 'wreath') {
    // one stem round the whole clock from the bottom, clockwise, and a short one the other way to close it
    const main = around(B + 0.12, Math.PI * 1.96, 1.3, 64)
    stem(main, 0, D * 1.1, { w0: 3.6, big: 1.45 })
    stem(around(B + 0.1, -Math.PI * 0.3, 2.8, 12), 0.15, D * 0.35, { w0: 2.4, big: 1.2 })
    shoot(main[20], outFrom(Math.PI, 1), D * 0.35 + 0.3)
    shoot(main[44], outFrom(-0.3, 1), D * 0.75 + 0.3)
  } else if (style === 'drape') {
    // a stem along the top, then strands hanging down from it on both sides, longer at the edges
    const top = around(-Math.PI - 0.15, Math.PI + 0.3, 0.9, 40)
    stem(top, 0, D * 0.55, { w0: 3.4, w1: 2.2, big: 1.35, every: 3 })
    // strands hang from the sides of the clock, outside its face, the outer ones longest
    for (const [k, f] of [0.03, 0.12, 0.22, 0.78, 0.88, 0.97].entries()) {
      const at = f * D * 0.55
      hang(top[Math.round(f * 40)], (0.2 + Math.abs(f - 0.5) * 0.55 + rand() * 0.08) * h, at + 0.15, D * 0.6, k)
    }
  } else if (style === 'curtain') {
    // a full fringe: strands all along the top, short over the clock's face and long at its sides
    const top = around(-Math.PI - 0.2, Math.PI + 0.4, 0.4, 44)
    stem(top, 0, D * 0.5, { w0: 3.2, w1: 2.4, big: 1.25, every: 3 })
    for (let k = 0; k <= 10; k++) {
      const f = k / 10, a = top[Math.round(0.02 * 44 + f * 0.96 * 44)]
      const edge = Math.abs(f - 0.5) * 2 // 0 over the middle, 1 at the sides
      const len = (edge > 0.6 ? 0.25 + edge * 0.5 : 0.07 + edge * 0.1 + rand() * 0.04) * h
      hang(a, len, f * D * 0.5 + 0.1, D * (0.3 + edge * 0.4), k, { w0: 1.4 + edge * 0.6, big: 0.8 + edge * 0.4 })
    }
  } else if (style === 'cascade') {
    // spilling over the top-right like a hanging basket: a heavy stem arches over the top and long strands pour down one side
    const top = around(-Math.PI * 0.85, Math.PI * 0.95, 1.7, 36)
    stem(top, 0, D * 0.5, { w0: 3.8, w1: 2.6, big: 1.55, every: 2 })
    const lens = [0.62, 0.8, 0.52, 0.36, 0.22]
    lens.forEach((l, k) => {
      const a = top[36 - k * 3]
      hang(a, l * h, D * 0.45 + k * 0.12, D * 0.75, k, { w0: 2 - k * 0.15, big: 1.25 })
    })
    hang(top[4], 0.35 * h, D * 0.15, D * 0.5, 7, { w0: 1.4, big: 1 })
  } else if (style === 'shelf') {
    // falling from above, as from a shelf: strands come down from the top edge and part round the clock
    const shelfY = -0.12 * h
    const xs = [-0.42, -0.3, -0.18, 0.2, 0.32, 0.44]
    xs.forEach((fx, k) => {
      const a = { x: cx + fx * w * 1.15, y: shelfY }
      const len = (0.45 + Math.abs(fx) * 0.9 + rand() * 0.1) * h
      hang(a, len, Math.abs(fx) < 0.25 ? 0 : 0.2, D * 0.95, k, { w0: 2.2, big: 1.2 })
    })
  } else if (style.startsWith('swag')) {
    const T = -Math.PI - 0.25, S = Math.PI + 0.5 // across the top, from just below the left side to just below the right
    const drips = (pins: (Pt & { at: number })[], skipEnds = true) => {
      for (let i = skipEnds ? 1 : 0; i < pins.length - (skipEnds ? 1 : 0); i++) hang(pins[i], (0.06 + rand() * 0.05) * h, pins[i].at, D * 0.3, i + 3, { w0: 1.2, big: 0.8 })
    }
    if (style === 'swag-round') {
      // scallops all the way round, bulging out: two stems twined together, thick with leaves, and a spray of
      // leaves where each scallop meets the next
      const n = round ? 6 : 8, sag = round ? 36 : 22 // smaller scallops round the box-shaped clocks, which have less room
      const pins = garland(B, Math.PI * 2, n, { sag, down: false, dur: D * 1.05, w0: 2.8, big: round ? 1.3 : 1.1, every: 1 })
      garland(B, Math.PI * 2, n, { sag: sag * 0.7, down: false, delay: 0.2, dur: D * 1.05, w0: 1.8, big: round ? 1.05 : 0.9, every: 1 })
      for (const p of pins.slice(0, -1)) {
        const out = Math.atan2(p.y - cy, p.x - cx)
        for (const [da, sz] of (round ? [[-0.55, 1.05], [0, 1.3], [0.55, 1.05]] : [[-0.5, 0.85], [0, 1.05], [0.5, 0.85]]) as [number, number][]) {
          const deg = ((out + da) * 180) / Math.PI + 90
          leaves.push({ x: p.x, y: p.y, deg, size: sz * scale * (0.9 + rand() * 0.2), color: leafColor(0.5 + rand() * 0.4), at: p.at + 0.15, px: p.x, py: p.y })
        }
      }
    } else if (style === 'swag-double') {
      // two rows of swags, the lower one deeper and offset, with tails
      const back = garland(T + 0.1, S - 0.2, 4, { sag: 44, dur: D * 0.75, w0: 2.4, big: 1.1, k: 1.02 })
      const front = garland(T, S, 5, { sag: 24, delay: 0.35, dur: D * 0.75 })
      drips(back)
      hang(front[0], 0.5 * h, D * 0.2, D * 0.6, 1, { w0: 1.8 })
      hang(front[5], 0.55 * h, 0.35 + D * 0.75, D * 0.6, 2, { w0: 1.8 })
    } else if (style === 'swag-drift') {
      // off-centre: swags drift from the upper left down the right side, ending in one long tail
      const pins = garland(-Math.PI * 0.82, Math.PI * 1.05, 4, { sag: 34 })
      hang(pins[0], 0.18 * h, 0.1, D * 0.4, 1, { w0: 1.5, big: 0.95 })
      hang(pins[4], 0.7 * h, D * 0.8, D * 0.8, 2, { w0: 2, big: 1.2 })
      hang(pins[3], 0.4 * h, D * 0.6, D * 0.6, 4, { w0: 1.5 })
      drips(pins.slice(0, 3))
    } else {
      const pins = garland(T, S, 5)
      hang(pins[0], 0.55 * h, D * 0.15, D * 0.6, 1, { w0: 1.8 })
      hang(pins[5], 0.6 * h, D * 0.8, D * 0.6, 2, { w0: 1.8 })
      drips(pins)
      if (style === 'swag-berry') pins.slice(1, -1).forEach((p) => berry(p, p.at))
      if (style === 'swag-bow') pins.slice(1, -1).forEach((p, i) => bows.push({ x: p.x, y: p.y, size: (i === 1 || i === 2 ? 1 : 0.85) * scale, at: p.at + 0.3 }))
    }
  } else {
    // creeping in from outside the bottom-left and top-right corners, along the rim, then curling off
    for (const [start, sweep, phase, delay] of [[Math.PI * 0.85, Math.PI * 0.55, 0.4, 0], [-Math.PI * 0.15, Math.PI * 0.55, 1.9, 0.3]] as const) {
      const pts: Pt[] = []
      // from just outside the clock, curving in to meet its rim
      const from = rim(start - Math.sign(sweep) * 0.55, 1.5), to = rim(start), via = rim(start - Math.sign(sweep) * 0.2, 1.22)
      for (let j = 0; j <= 10; j++) {
        const t = j / 10, u = 1 - t
        pts.push({ x: u * u * from.x + 2 * u * t * via.x + t * t * to.x, y: u * u * from.y + 2 * u * t * via.y + t * t * to.y })
      }
      pts.push(...around(start, sweep, phase, 24).slice(1))
      // the tip lifts off the rim in a loose curl
      const end = pts[pts.length - 1], ea = start + sweep
      for (let j = 1; j <= 8; j++) {
        const t = j / 8, ang = ea + t * 2.6
        pts.push({ x: end.x + (Math.cos(ea) * 14 + Math.cos(ang + Math.PI / 2) * 9) * t * scale, y: end.y + (Math.sin(ea) * 14 + Math.sin(ang + Math.PI / 2) * 9) * t * scale })
      }
      stem(pts, delay, D, { w0: 3.8, big: 1.6 })
      shoot(pts[14], outFrom(start + sweep * 0.2, 1), delay + D * 0.33 + 0.3, 26)
    }
  }
  return { segs, leaves, roots, strands, berries, bows, duration }
}
