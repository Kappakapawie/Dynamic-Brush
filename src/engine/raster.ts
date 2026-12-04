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
    const [bx0, by0, bx1, by1] = bb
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
    for (let py = by0; py <= by1; py++)
      for (let px = bx0; px <= bx1; px++) {
        const i = py * W + px
        const j = i * 3
        if (base) { target.rgb[j] = base.rgb[j]; target.rgb[j + 1] = base.rgb[j + 1]; target.rgb[j + 2] = base.rgb[j + 2] }
        const a0 = A[i]
        if (a0 <= 0.001) continue
        const alpha = (buildUp ? 1 - (1 - a0) ** 1.6 : a0) * opacity
        const raw = this.A[i]
        for (let ch = 0; ch < 3; ch++) {
          const colc = raw > 0 ? C[j + ch] / raw : 0
          const bs = target.rgb[j + ch]
          target.rgb[j + ch] = bs * (1 - alpha) + blend(mode, bs, colc) * alpha
        }
      }
  }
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
