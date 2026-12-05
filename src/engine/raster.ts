import { type Brush, n, on, s } from './brush'
import { GRAIN_RES, grainAdjust, grainRecipe, makeGrain } from './grain'
import { sample, sampleWrap, type Mask } from './mask'
import type { Dab } from './stroke'
import { dualRecipe, makeTip, tipRecipe, TIP_RES } from './tip'

export type RGB = [number, number, number]

/** An RGB image with channels in [0, 1]. */
export type Canvas = { w: number; h: number; rgb: Float32Array }

export function makeCanvas(w: number, h: number, paper: RGB = [1, 1, 1]): Canvas {
  const rgb = new Float32Array(w * h * 3)
  for (let i = 0; i < w * h; i++) rgb.set(paper, i * 3)
  return { w, h, rgb }
}

export function fillRect(c: Canvas, x0: number, y0: number, x1: number, y1: number, col: RGB, alpha = 1) {
  for (let y = Math.max(0, Math.floor(y0)); y < Math.min(c.h, Math.ceil(y1)); y++)
    for (let x = Math.max(0, Math.floor(x0)); x < Math.min(c.w, Math.ceil(x1)); x++) {
      const k = (y * c.w + x) * 3
      for (let j = 0; j < 3; j++) c.rgb[k + j] = c.rgb[k + j] * (1 - alpha) + col[j] * alpha
    }
}

/** RGBA bytes for ImageData / PNG. */
export function toRGBA(c: Canvas, out = new Uint8ClampedArray(c.w * c.h * 4)): Uint8ClampedArray {
  for (let i = 0; i < c.w * c.h; i++) {
    out[i * 4] = c.rgb[i * 3] * 255
    out[i * 4 + 1] = c.rgb[i * 3 + 1] * 255
    out[i * 4 + 2] = c.rgb[i * 3 + 2] * 255
    out[i * 4 + 3] = 255
  }
  return out
}

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x)
const mix = (a: number, b: number, t: number) => a + (b - a) * t

/**
 * Photoshop texture/dual-brush modes, per pixel. v = tip value, t = texture (or second
 * tip) value, d = depth, fill = how hard the paint is laid down (dab flow x opacity, or the
 * stroke's coverage). Height, Linear Height and Hard Mix depend on fill: at full strength
 * Photoshop paints them solid (checked against Photoshop's thumbnails, spec 002); weaker
 * paint only reaches the texture's high points.
 */
export function textureMode(mode: string, v: number, t: number, d: number, fill = v): number {
  const gap = (1 - clamp01(fill)) * 1.6 // how far below the texture's top the paint stops
  switch (mode) {
    case 'multiply':
      return v * (1 - d * (1 - t))
    case 'subtract':
      return clamp01(v - d * (1 - t))
    case 'darken':
      return Math.min(v, 1 - d * (1 - t))
    case 'overlay': {
      const o = v < 0.5 ? 2 * v * t : 1 - 2 * (1 - v) * (1 - t)
      return clamp01(mix(v, o, d))
    }
    case 'colorDodge':
      return clamp01(mix(v, v / Math.max(1e-3, 1 - t * 0.98), d))
    case 'colorBurn':
      return clamp01(mix(v, 1 - (1 - v) / Math.max(1e-3, t), d))
    case 'linearBurn':
      return clamp01(mix(v, v + t - 1, d))
    case 'hardMix':
      return clamp01(mix(v, v * clamp01((fill + t - 1) / 0.04 + 1), d))
    case 'height':
      // paint reaches the texture's high points first; stronger paint fills lower points
      return clamp01(mix(v, v * clamp01((t - gap) / 0.1 + 1), d))
    case 'linearHeight':
      return clamp01(mix(v, v * clamp01((t - gap) / 0.5 + 1), d))
    default:
      return v
  }
}

function hsv(r: number, g: number, b: number): RGB {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), dl = mx - mn
  let h = 0
  if (dl > 0) {
    if (mx === r) h = ((g - b) / dl) % 6
    else if (mx === g) h = (b - r) / dl + 2
    else h = (r - g) / dl + 4
    h /= 6
    if (h < 0) h += 1
  }
  return [h, mx === 0 ? 0 : dl / mx, mx]
}

function rgbOf(h: number, sat: number, v: number): RGB {
  h = ((h % 1) + 1) % 1
  const i = Math.floor(h * 6), f = h * 6 - i
  const p = v * (1 - sat), q = v * (1 - f * sat), t = v * (1 - (1 - f) * sat)
  return ([[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][i % 6]) as RGB
}

export function dabColour(dab: Dab, fg: RGB, bg: RGB, purity: number): RGB {
  const base: RGB = [mix(fg[0], bg[0], dab.mix), mix(fg[1], bg[1], dab.mix), mix(fg[2], bg[2], dab.mix)]
  if (dab.dh === 0 && dab.ds === 0 && dab.db === 0 && purity === 0) return base
  const [h, sat, v] = hsv(...base)
  return rgbOf(h + dab.dh, clamp01(sat * (1 + purity) + dab.ds * 0.6), clamp01(v + dab.db * 0.5))
}

export type RenderContext = {
  fg: RGB
  bg: RGB
  /** Same scale as passed to planStroke; scales the grain with the preview. */
  scale: number
  /** Dual-brush dabs, when the brush uses Break-up. */
  dual?: Dab[]
  /** Quick low-resolution rendering, only for comparing brushes (never shown). */
  draft?: boolean
  /** The canvas under the stroke (before it). Wet brushes mix with it (spec 005). */
  under?: Canvas
  /** The paper colour: dry paper is not paint, so wet brushes don't pick it up or smear it. */
  paper?: RGB
}

const DRAFT_RES = 32

/**
 * Smallest power-of-two resolution (32..full) that still gives about one texel per
 * screen pixel. Small previews don't need 128 px tips and grain, and building them
 * is most of the cost of a new brush.
 */
export function resFor(pixels: number, full: number): number {
  let r = 32
  while (r < full && r < pixels) r *= 2
  return Math.min(r, full)
}

function blend(mode: string, base: number, c: number): number {
  switch (mode) {
    case 'multiply':
      return base * c
    case 'darken':
      return Math.min(base, c)
    case 'colorBurn':
      return c <= 0 ? 0 : clamp01(1 - (1 - base) / c)
    case 'linearBurn':
      return clamp01(base + c - 1)
    case 'screen':
      return 1 - (1 - base) * (1 - c)
    case 'lighten':
      return Math.max(base, c)
    case 'colorDodge':
      return c >= 1 ? 1 : clamp01(base / (1 - c))
    case 'linearDodge':
      return clamp01(base + c)
    default:
      return c
  }
}

/** Stamp one tip mask into a coverage buffer with max(). Used for the dual tip. */
function stampMax(buf: Float32Array, W: number, H: number, tip: Mask, dab: Dab) {
  const r = (dab.d / 2) * 1.42
  const cos = Math.cos(dab.angle), sin = Math.sin(dab.angle)
  const N = tip.w
  const k = N / dab.d
  for (let py = Math.max(0, Math.floor(dab.y - r)); py <= Math.min(H - 1, Math.ceil(dab.y + r)); py++)
    for (let px = Math.max(0, Math.floor(dab.x - r)); px <= Math.min(W - 1, Math.ceil(dab.x + r)); px++) {
      const dx = px + 0.5 - dab.x, dy = py + 0.5 - dab.y
      const u = (dx * cos + dy * sin) * k + N / 2 - 0.5
      const v = (-dx * sin + dy * cos) * k + N / 2 - 0.5
      const val = sample(tip, u, v)
      const i = py * W + px
      if (val > buf[i]) buf[i] = val
    }
}

/**
 * One stroke in progress (Photoshop's model): dabs accumulate in a stroke buffer, which is
 * composited onto the canvas as a whole. Dabs can be added incrementally while drawing.
 */
export class StrokeBuffer {
  readonly W: number
  readonly H: number
  private A: Float32Array
  private C: Float32Array
  private dualBuf: Float32Array | null = null
  private dualDone = 0
  private bx0: number
  private by0: number
  private bx1 = -1
  private by1 = -1
  private sizeSum = 0
  private count = 0
  private tip: Mask
  private grain: Mask | null
  private adj: (t: number) => number
  // wet mixing (spec 005): the paint the brush has picked up, and where the last dab was
  private wet: number
  private dirt: [number, number, number] | null = null
  private first: RGB | null = null
  private lastDab: Dab | null = null
  // real-media effects (spec 006): where the nib started and is now, and the blooms placed so far
  private media: { gran: number; blooms: number; bleed: number; pool: number } | null
  private startDab: Dab | null = null
  private endDab: Dab | null = null
  private prevDab: Dab | null = null
  private bloomList: { x: number; y: number; r: number; p1: number; p2: number }[] = []
  private colSum = [0, 0, 0, 0] // the stroke's average colour, for the paper the paint bleeds into

  constructor(W: number, H: number, private b: Brush, private ctx: RenderContext) {
    this.W = W
    this.H = H
    this.bx0 = W
    this.by0 = H
    this.A = new Float32Array(W * H)
    this.C = new Float32Array(W * H * 3)
    // drafts (tiny previews used to compare brushes) use small tips and grain: much faster to build
    const tipPx = n(b, 'size') * ctx.scale
    const grainPx = n(b, 'grainScale') * ctx.scale * 1.5 * GRAIN_RES
    this.tip = makeTip(tipRecipe(b), ctx.draft ? DRAFT_RES : resFor(tipPx, TIP_RES))
    this.grain = on(b, 'grainOn') ? makeGrain(grainRecipe(b), ctx.draft ? DRAFT_RES : resFor(grainPx, GRAIN_RES)) : null
    this.adj = grainAdjust(b)
    if (on(b, 'dualOn')) this.dualBuf = new Float32Array(W * H)
    this.wet = (n(b, 'wetness') || 0) > 0 && ctx.under ? n(b, 'wetness') : 0
    const m = { gran: n(b, 'granulation') || 0, blooms: n(b, 'blooms') || 0, bleed: n(b, 'bleed') || 0, pool: n(b, 'pooling') || 0 }
    this.media = m.gran > 0 || m.blooms > 0 || m.bleed > 0 || m.pool > 0 ? m : null
  }

  /** What the canvas shows now at a pixel: the paint under the stroke with this stroke on top (normal blend). */
  private seen(px: number, py: number, out: number[]) {
    const { W, H, A, C } = this
    const x = px < 0 ? 0 : px >= W ? W - 1 : px, y = py < 0 ? 0 : py >= H ? H - 1 : py
    const i = y * W + x, j = i * 3, u = this.ctx.under!.rgb
    const op = n(this.b, 'opacity'), mine = A[i] * op, keep = 1 - mine
    // only paint mixes: bare paper is dry, so it is taken out of what the brush sees
    const p = this.ctx.paper
    const wu = p ? clamp01((Math.abs(u[j] - p[0]) + Math.abs(u[j + 1] - p[1]) + Math.abs(u[j + 2] - p[2])) * 5) : 1
    const amount = mine + keep * wu
    if (amount <= 1e-4) { out[0] = out[1] = out[2] = out[3] = 0; return }
    out[0] = (C[j] * op + u[j] * keep * wu) / amount
    out[1] = (C[j + 1] * op + u[j + 1] * keep * wu) / amount
    out[2] = (C[j + 2] * op + u[j + 2] * keep * wu) / amount
    out[3] = clamp01(amount)
  }

  /** Number of main dabs stamped so far. */
  get stamped() { return this.count }

  private grainAt(px: number, py: number) {
    // pixels per texel; a lower-resolution grain has bigger texels, so the tile keeps its size
    const gs = (n(this.b, 'grainScale') * this.ctx.scale * 1.5 * GRAIN_RES) / this.grain!.w
    return this.adj(sampleWrap(this.grain!, px / gs, py / gs))
  }

  /** Stamp second-tip dabs (Dual Brush); call with the full planned list, it continues where it left off. */
  addDual(dual: Dab[]) {
    if (!this.dualBuf) return
    const dualPx = n(this.b, 'size') * this.ctx.scale * n(this.b, 'dualSize')
    const dtip = makeTip(dualRecipe(this.b), this.ctx.draft ? DRAFT_RES : resFor(dualPx, TIP_RES))
    for (let k = this.dualDone; k < dual.length; k++) stampMax(this.dualBuf, this.W, this.H, dtip, dual[k])
    this.dualDone = Math.max(this.dualDone, dual.length)
  }

  /** Stamp main dabs. */
  add(dabs: Dab[]) {
    const { W, H, A, C, b } = this
    const tip = this.tip
    const eachTip = this.grain !== null && on(b, 'grainEachTip')
    const gmode = s(b, 'grainMode')
    const dualMode = s(b, 'dualMode')
    const noise = on(b, 'noise')
    const purity = n(b, 'purity')
    const dual = this.dualBuf
    for (const dab of dabs) {
      this.count++
      this.sizeSum += dab.d
      if (this.media) this.track(dab)
      const strength = dab.flow * dab.opacity
      if (strength <= 0) continue
      let col = dabColour(dab, this.ctx.fg, this.ctx.bg, purity)
      // wet mixing: pick up the colour under the brush, drag paint from back along the stroke
      const wet = this.wet
      let smear = 0, melt = 0, sdx = 0, sdy = 0
      if (wet > 0) {
        const last = this.lastDab
        const dist = last ? Math.hypot(dab.x - last.x, dab.y - last.y) : 0
        if (!this.first) { this.first = col; this.dirt = [col[0], col[1], col[2]] }
        const d = this.dirt!
        const probe = [0, 0, 0, 0], avg = [0, 0, 0]
        const r = dab.d * 0.3
        let paint = 0
        for (const [ox, oy] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) {
          this.seen(Math.round(dab.x + ox), Math.round(dab.y + oy), probe)
          // bare paper counts as the brush's own colour: nothing to pick up there
          for (let c = 0; c < 3; c++) avg[c] += (d[c] + (probe[c] - d[c]) * probe[3]) / 5
          paint += probe[3] / 5
        }
        const rate = paint * (1 - (1 - 0.11 * wet ** 1.3) ** (dist / Math.max(0.5, 0.09 * dab.d)))
        for (let c = 0; c < 3; c++) d[c] += (avg[c] - d[c]) * rate
        // the dab's own colour (colour dynamics) shifted by the dirt the brush carries
        col = [clamp01(col[0] + d[0] - this.first[0]), clamp01(col[1] + d[1] - this.first[1]), clamp01(col[2] + d[2] - this.first[2])]
        if (last && dist > 0) {
          const back = dab.d * 0.32
          sdx = ((dab.x - last.x) / dist) * back; sdy = ((dab.y - last.y) / dist) * back
          smear = clamp01((wet - 0.15) / 0.85) * 0.7
        }
        melt = 0.35 * clamp01((wet - 0.5) / 0.5)
        this.lastDab = dab
      }
      if (this.media) { const cs = this.colSum; cs[0] += col[0] * strength; cs[1] += col[1] * strength; cs[2] += col[2] * strength; cs[3] += strength }
      const soft = 1 - 0.6 * wet // wet paint: softer edges, bristle marks melt away
      const seen = [0, 0, 0, 0]
      const cos = Math.cos(dab.angle), sin = Math.sin(dab.angle)
      // tight bounds of the rotated, squashed tip square
      const hx = dab.d / 2, hy = (dab.d / 2) * Math.max(0.05, dab.round)
      const ex = Math.abs(cos) * hx + Math.abs(sin) * hy + 1
      const ey = Math.abs(sin) * hx + Math.abs(cos) * hy + 1
      const x0 = Math.max(0, Math.floor(dab.x - ex)), x1 = Math.min(W - 1, Math.ceil(dab.x + ex))
      const y0 = Math.max(0, Math.floor(dab.y - ey)), y1 = Math.min(H - 1, Math.ceil(dab.y + ey))
      if (x1 < x0 || y1 < y0) continue
      this.bx0 = Math.min(this.bx0, x0); this.by0 = Math.min(this.by0, y0)
      this.bx1 = Math.max(this.bx1, x1); this.by1 = Math.max(this.by1, y1)
      const N = tip.w
      const k = N / dab.d
      const kr = k / Math.max(0.05, dab.round)
      const fx = dab.flipX ? -1 : 1, fy = dab.flipY ? -1 : 1
      // u, v are linear in px: step them instead of recomputing
      const ux = fx * cos * k, uy = fx * sin * k
      const vx = -fy * sin * kr, vy = fy * cos * kr
      const half = N / 2 - 0.5
      const td = tip.data
      for (let py = y0; py <= y1; py++) {
        const dy = py + 0.5 - dab.y
        const dx0 = x0 + 0.5 - dab.x
        let u = dx0 * ux + dy * uy + half
        let v = dx0 * vx + dy * vy + half
        for (let px = x0; px <= x1; px++, u += ux, v += vx) {
          if (u <= -1 || v <= -1 || u >= N || v >= N) continue
          const iu = Math.floor(u), iv = Math.floor(v)
          const fu = u - iu, fv = v - iv
          const r0 = iv * N, r1 = r0 + N
          const a00 = iu >= 0 && iv >= 0 ? td[r0 + iu] : 0
          const a10 = iu + 1 < N && iv >= 0 ? td[r0 + iu + 1] : 0
          const a01 = iu >= 0 && iv + 1 < N ? td[r1 + iu] : 0
          const a11 = iu + 1 < N && iv + 1 < N ? td[r1 + iu + 1] : 0
          let val = (a00 + (a10 - a00) * fu) * (1 - fv) + (a01 + (a11 - a01) * fu) * fv
          if (val <= 0.002) continue
          const i = py * W + px
          if (dual) val = textureMode(dualMode, val, dual[i], 1, strength)
          if (eachTip) val = textureMode(gmode, val, this.grainAt(px, py), dab.depth, strength)
          if (noise) {
            const h = (Math.sin(px * 12.9898 + py * 78.233) * 43758.5453) % 1
            val = clamp01(val + (Math.abs(h) - 0.5) * 2.4 * val * (1 - val))
          }
          const a = (wet > 0 ? val ** soft : val) * strength
          if (a <= 0) continue
          let p0 = col[0], p1 = col[1], p2 = col[2]
          if (smear > 0) {
            this.seen(Math.round(px - sdx), Math.round(py - sdy), seen)
            const t = smear * seen[3]
            p0 += (seen[0] - p0) * t; p1 += (seen[1] - p1) * t; p2 += (seen[2] - p2) * t
          }
          if (melt > 0) {
            this.seen(px, py, seen)
            const t = melt * seen[3]
            p0 += (seen[0] - p0) * t; p1 += (seen[1] - p1) * t; p2 += (seen[2] - p2) * t
          }
          A[i] = A[i] * (1 - a) + a
          const j = i * 3
          C[j] = C[j] * (1 - a) + p0 * a
          C[j + 1] = C[j + 1] * (1 - a) + p1 * a
          C[j + 2] = C[j + 2] * (1 - a) + p2 * a
        }
      }
    }
  }

  /** Remember the nib's path for the media effects; a bloom may start at this dab (seeded by where it is). */
  private track(dab: Dab) {
    if (!this.startDab) this.startDab = dab
    this.endDab = dab
    const m = this.media!
    const prev = this.prevDab
    this.prevDab = dab
    if (m.blooms <= 0 || !prev) return
    const dist = Math.hypot(dab.x - prev.x, dab.y - prev.y)
    // about one bloom per 3 brush widths at full strength; the hash makes the same stroke bloom the same way
    const h = hash01(Math.round(dab.x * 7.3) * 131 + Math.round(dab.y * 5.1) * 17 + this.count * 3)
    if (h >= (m.blooms * dist) / (2 * dab.d)) return
    const h2 = hash01(this.count * 7.7 + dab.x), h3 = hash01(this.count * 3.1 + dab.y)
    const off = dab.d * 0.25
    this.bloomList.push({
      x: dab.x + (h2 - 0.5) * off, y: dab.y + (h3 - 0.5) * off,
      r: dab.d * (0.3 + 0.3 * h2) * (0.6 + 0.6 * m.blooms), p1: h3 * 6.28, p2: h2 * 6.28,
    })
  }

  /** How far bleeding reaches past the painted stroke, in px. */
  private bleedReach(): number {
    const m = this.media
    if (!m || m.bleed <= 0 || this.count === 0) return 0
    return Math.max(1, Math.round((this.sizeSum / this.count) * (0.08 + 0.32 * m.bleed)))
  }

  /**
   * The real-media effects on the finished stroke's coverage (spec 006): bleed (edges feather
   * out unevenly, darker rim), granulation (pigment settles into the paper's dips, more where the
   * wash is thin), blooms (pale cauliflower spots with dark rims) and ink pooling where the nib
   * started and is now. Changes `A` in place and returns a density factor for the final alpha.
   */
  private mediaPass(A: Float32Array, bb: [number, number, number, number]): MediaFx {
    const m = this.media!
    const { W, H, C } = this
    let [x0, y0, x1, y1] = bb
    if (m.bleed > 0) {
      const r = this.bleedReach()
      x0 = Math.max(0, x0 - r); y0 = Math.max(0, y0 - r); x1 = Math.min(W - 1, x1 + r); y1 = Math.min(H - 1, y1 + r)
    }
    // everything works on buffers the size of the stroke's box, not the canvas
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1
    const dens = new Float32Array(bw * bh).fill(1)
    let col: MediaFx['col'] = null
    if (m.bleed > 0) {
      const r = this.bleedReach()
      const box: Box = [x0, y0, x1, y1]
      const Ab = blurBox(A, W, 1, 0, box, r)
      const cs = this.colSum, k = cs[3] > 0 ? 1 / cs[3] : 0
      col = [cs[0] * k, cs[1] * k, cs[2] * k]
      const reach = 0.5 + 0.5 * m.bleed
      const nominal = n(this.b, 'size') * this.ctx.scale // stable during the stroke, so the tiles are reused
      const n1 = noiseTile(nominal * 0.35, 1), n2 = noiseTile(Math.max(1.5, nominal * 0.1), 2)
      for (let py = y0; py <= y1; py++)
        for (let px = x0; px <= x1; px++) {
          const i = py * W + px, l = (py - y0) * bw + (px - x0)
          const a = A[i], ab = Ab[l]
          if (a <= 0 && ab <= 0) continue
          // the rim: pigment gathers where the paint meets the dry paper
          if (a > ab) dens[l] *= 1 + m.bleed * 2 * (a - ab)
          // feathering out, unevenly: the paper takes the water in some places more than others
          const ti = (py & TILE_MASK) * TILE + (px & TILE_MASK)
          const nz = n1[ti] * 0.7 + n2[ti] * 0.3
          const feather = clamp01(ab * (0.5 + 1.3 * nz) * 1.2) * reach
          if (feather > a) A[i] = feather
        }
    }
    if (m.gran > 0) {
      const cell = 3 * this.ctx.scale
      const n1 = noiseTile(cell, 3), n2 = noiseTile(cell * 2.6, 4), g = grit()
      for (let py = y0; py <= y1; py++)
        for (let px = x0; px <= x1; px++) {
          const a = A[py * W + px]
          if (a <= 0) continue
          const ti = (py & TILE_MASK) * TILE + (px & TILE_MASK)
          const dip = 0.5 - (n1[ti] * 0.5 + n2[ti] * 0.3 + g[ti] * 0.2) // > 0 in the dips, where pigment settles
          dens[(py - y0) * bw + (px - x0)] *= Math.max(0, 1 + m.gran * 2.8 * dip * (1.2 - 0.6 * a))
        }
    }
    for (const bl of this.bloomList) {
      const R = bl.r, ext = R * 1.2
      for (let py = Math.max(y0, Math.floor(bl.y - ext)); py <= Math.min(y1, Math.ceil(bl.y + ext)); py++)
        for (let px = Math.max(x0, Math.floor(bl.x - ext)); px <= Math.min(x1, Math.ceil(bl.x + ext)); px++) {
          if (A[py * W + px] <= 0) continue
          const dx = px + 0.5 - bl.x, dy = py + 0.5 - bl.y
          const th = Math.atan2(dy, dx)
          const t = Math.hypot(dx, dy) / (R * (1 + 0.22 * Math.sin(5 * th + bl.p1) + 0.12 * Math.sin(9 * th + bl.p2)))
          if (t > 1.15) continue
          const pale = 1 - 0.75 * m.blooms * clamp01((0.95 - t) / 0.25)
          const rim = 1 + 1.5 * m.blooms * Math.exp(-(((t - 0.95) / 0.13) ** 2))
          dens[(py - y0) * bw + (px - x0)] *= pale * rim
        }
    }
    if (m.pool > 0 && this.startDab) {
      const ends = this.endDab && this.endDab !== this.startDab ? [this.startDab, this.endDab] : [this.startDab]
      for (const d of ends) {
        const R = d.d * 0.55
        for (let py = Math.max(y0, Math.floor(d.y - R)); py <= Math.min(y1, Math.ceil(d.y + R)); py++)
          for (let px = Math.max(x0, Math.floor(d.x - R)); px <= Math.min(x1, Math.ceil(d.x + R)); px++) {
            if (A[py * W + px] <= 0) continue
            const t = Math.hypot(px + 0.5 - d.x, py + 0.5 - d.y) / R
            if (t < 1) dens[(py - y0) * bw + (px - x0)] *= 1 + m.pool * 0.9 * (1 - t * t)
          }
      }
    }
    return { dens, col, bounds: [x0, y0, x1, y1], bw }
  }

  /** Bounding box of painted pixels so far, or null. */
  bounds(): [number, number, number, number] | null {
    return this.bx1 < this.bx0 ? null : [this.bx0, this.by0, this.bx1, this.by1]
  }

  /**
   * Composite the stroke onto `target`. With `base`, pixels inside the stroke's bounds are
   * first restored from `base` (so a stroke being drawn can be re-composited every frame).
   */
  compositeOnto(target: Canvas, base?: Canvas) {
    const bb = this.bounds()
    if (!bb) return
    let [bx0, by0, bx1, by1] = bb
    const { W, b } = this
    const A = this.A.slice()
    const C = this.C
    const grainStroke = this.grain !== null && !on(b, 'grainEachTip')
    const gmode = s(b, 'grainMode')
    const depth = n(b, 'grainDepth')
    const scaleBy = new Float32Array(A.length).fill(1)
    if (grainStroke)
      for (let py = by0; py <= by1; py++)
        for (let px = bx0; px <= bx1; px++) {
          const i = py * W + px
          if (A[i] > 0) {
            const nv = textureMode(gmode, A[i], this.grainAt(px, py), depth)
            scaleBy[i] *= nv / A[i]
            A[i] = nv
          }
        }
    if (on(b, 'wetEdges') && this.count > 0) {
      const avg = this.sizeSum / this.count
      const blurred = boxBlur(A, W, this.H, bx0, by0, bx1, by1, Math.max(1, Math.round(avg * 0.15)))
      for (let py = by0; py <= by1; py++)
        for (let px = bx0; px <= bx1; px++) {
          const i = py * W + px
          if (A[i] <= 0) continue
          const nv = clamp01(A[i] * 0.5 + Math.max(0, A[i] - blurred[i]) * 1.6)
          scaleBy[i] *= nv / A[i]
          A[i] = nv
        }
    }
    const opacity = n(b, 'opacity')
    const buildUp = on(b, 'buildUp')
    const mode = s(b, 'blendMode')
    const fx = this.media ? this.mediaPass(A, bb) : null
    if (fx) [bx0, by0, bx1, by1] = fx.bounds
    for (let py = by0; py <= by1; py++)
      for (let px = bx0; px <= bx1; px++) {
        const i = py * W + px
        const j = i * 3
        if (base) { target.rgb[j] = base.rgb[j]; target.rgb[j + 1] = base.rgb[j + 1]; target.rgb[j + 2] = base.rgb[j + 2] }
        const a0 = A[i]
        if (a0 <= 0.001) continue
        let alpha = (buildUp ? 1 - (1 - a0) ** 1.6 : a0) * opacity
        const l = fx ? (py - by0) * fx.bw + (px - bx0) : 0
        if (fx) alpha = clamp01(alpha * fx.dens[l])
        const raw = this.A[i]
        // bled pixels lie outside the painted stroke: they take the colour of the paint next to them
        const bc = fx?.col && raw < 0.05 ? fx.col : null
        for (let ch = 0; ch < 3; ch++) {
          const colc = bc ? bc[ch] : raw > 0 ? C[j + ch] / raw : 0
          const bs = target.rgb[j + ch]
          target.rgb[j + ch] = bs * (1 - alpha) + blend(mode, bs, colc) * alpha
        }
      }
  }
}

type Box = [number, number, number, number]
export interface MediaFx {
  /** Density factor applied to the final alpha, per pixel of `bounds` (row width `bw`). */
  dens: Float32Array
  /** The colour of bled pixels (the stroke's average colour), when bleeding. */
  col: RGB | null
  bounds: Box
  bw: number
}

/**
 * Box blur of one channel of `src` (row width W, `stride` values per pixel, channel `off`)
 * inside `box`, treating everything outside the box as 0. Returns a buffer the size of the box.
 */
function blurBox(src: Float32Array, W: number, stride: number, off: number, box: Box, r: number): Float32Array {
  const [x0, y0, x1, y1] = box
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1, k = 1 / (2 * r + 1)
  const tmp = new Float32Array(bw * bh), out = new Float32Array(bw * bh)
  for (let y = 0; y < bh; y++) {
    const row = (y + y0) * W
    let acc = 0
    for (let x = 0; x < Math.min(r, bw); x++) acc += src[(row + x0 + x) * stride + off]
    for (let x = 0; x < bw; x++) {
      if (x + r < bw) acc += src[(row + x0 + x + r) * stride + off]
      if (x - r - 1 >= 0) acc -= src[(row + x0 + x - r - 1) * stride + off]
      tmp[y * bw + x] = acc * k
    }
  }
  for (let x = 0; x < bw; x++) {
    let acc = 0
    for (let y = 0; y < Math.min(r, bh); y++) acc += tmp[y * bw + x]
    for (let y = 0; y < bh; y++) {
      if (y + r < bh) acc += tmp[(y + r) * bw + x]
      if (y - r - 1 >= 0) acc -= tmp[(y - r - 1) * bw + x]
      out[y * bw + x] = acc * k
    }
  }
  return out
}

/** Deterministic 0..1 hash. */
function hash01(x: number): number {
  const v = Math.sin(x * 12.9898 + 78.233) * 43758.5453
  return v - Math.floor(v)
}

/** Seamless value-noise tiles (512 px), cached per cell size (rounded to a few steps per octave). */
const TILE = 512, TILE_MASK = TILE - 1
const tiles = new Map<string, Float32Array>()
function noiseTile(cell: number, seed: number): Float32Array {
  // a whole number of lattice cells per tile keeps it seamless
  const p = Math.max(1, Math.round(2 ** (Math.round(Math.log2(TILE / Math.max(1, cell)) * 3) / 3)))
  const key = `${p}:${seed}`
  let t = tiles.get(key)
  if (t) return t
  if (tiles.size > 32) tiles.clear()
  const lat = new Float32Array(p * p)
  for (let k = 0; k < p * p; k++) lat[k] = hash01(k * 157.31 + seed * 311.7)
  t = new Float32Array(TILE * TILE)
  const sm = new Float32Array(TILE), ix = new Int32Array(TILE)
  for (let x = 0; x < TILE; x++) { const g = (x / TILE) * p; ix[x] = Math.floor(g); const f = g - ix[x]; sm[x] = f * f * (3 - 2 * f) }
  for (let y = 0; y < TILE; y++) {
    const y0 = ix[y] % p, y1 = (ix[y] + 1) % p, fy = sm[y]
    for (let x = 0; x < TILE; x++) {
      const x0 = ix[x] % p, x1 = (ix[x] + 1) % p, fx = sm[x]
      const a = lat[y0 * p + x0], b = lat[y0 * p + x1], c = lat[y1 * p + x0], d = lat[y1 * p + x1]
      t[y * TILE + x] = (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy
    }
  }
  tiles.set(key, t)
  return t
}

/** A little per-pixel grit, as a seamless tile. */
let gritTile: Float32Array | null = null
function grit(): Float32Array {
  if (!gritTile) { gritTile = new Float32Array(TILE * TILE); for (let k = 0; k < TILE * TILE; k++) gritTile[k] = hash01((k & TILE_MASK) * 1.31 + (k >> 9) * 7.77) }
  return gritTile
}

/** Render dabs as one finished stroke onto the canvas. */
export function renderStroke(c: Canvas, b: Brush, dabs: Dab[], ctx: RenderContext): void {
  if (dabs.length === 0) return
  const sb = new StrokeBuffer(c.w, c.h, b, { ...ctx, under: ctx.under ?? ((n(b, 'wetness') || 0) > 0 ? copyCanvas(c) : undefined) })
  if (ctx.dual) sb.addDual(ctx.dual)
  sb.add(dabs)
  sb.compositeOnto(c)
}

export function copyCanvas(c: Canvas): Canvas {
  return { w: c.w, h: c.h, rgb: c.rgb.slice() }
}

function boxBlur(src: Float32Array, W: number, H: number, x0: number, y0: number, x1: number, y1: number, r: number): Float32Array {
  const tmp = new Float32Array(src.length)
  const out = new Float32Array(src.length)
  for (let y = y0; y <= y1; y++) {
    let acc = 0, cnt = 0
    for (let x = x0 - r; x <= x1 + r; x++) {
      if (x + r <= x1 && x + r >= x0) { acc += src[y * W + x + r]; cnt++ }
      if (x - r - 1 >= x0 && x - r - 1 <= x1) { acc -= src[y * W + x - r - 1]; cnt-- }
      if (x >= x0 && x <= x1) tmp[y * W + x] = cnt > 0 ? acc / (2 * r + 1) : 0
    }
  }
  for (let x = x0; x <= x1; x++) {
    let acc = 0
    for (let y = y0 - r; y <= y1 + r; y++) {
      if (y + r <= y1 && y + r >= y0) acc += tmp[(y + r) * W + x]
      if (y - r - 1 >= y0 && y - r - 1 <= y1) acc -= tmp[(y - r - 1) * W + x]
      if (y >= y0 && y <= y1) out[y * W + x] = acc / (2 * r + 1)
    }
  }
  return out
}
