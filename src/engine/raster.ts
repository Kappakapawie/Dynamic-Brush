import { type Brush, n, on, s } from './brush'
import { grainAdjust, grainRecipe, makeGrain } from './grain'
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
 * tip) value, d = depth. Approximations to calibrate against Photoshop in M2.
 */
export function textureMode(mode: string, v: number, t: number, d: number): number {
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
      return clamp01(mix(v, v + t >= 1 ? v : 0, d))
    case 'height': {
      // paint reaches the texture's high points first; more tip value fills lower points
      const edge = 1 - t
      const h = clamp01((v - edge + 0.08) / 0.16)
      return clamp01(mix(v, h * v, d))
    }
    case 'linearHeight':
      return clamp01(mix(v, (v - (1 - t)) / 0.5, d))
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
    default:
      return c
  }
}

/** Stamp one tip mask into a coverage buffer with max(). Used for the dual tip. */
function stampMax(buf: Float32Array, W: number, H: number, tip: Mask, dab: Dab) {
  const r = (dab.d / 2) * 1.42
  const cos = Math.cos(dab.angle), sin = Math.sin(dab.angle)
  const k = TIP_RES / dab.d
  for (let py = Math.max(0, Math.floor(dab.y - r)); py <= Math.min(H - 1, Math.ceil(dab.y + r)); py++)
    for (let px = Math.max(0, Math.floor(dab.x - r)); px <= Math.min(W - 1, Math.ceil(dab.x + r)); px++) {
      const dx = px + 0.5 - dab.x, dy = py + 0.5 - dab.y
      const u = (dx * cos + dy * sin) * k + TIP_RES / 2 - 0.5
      const v = (-dx * sin + dy * cos) * k + TIP_RES / 2 - 0.5
      const val = sample(tip, u, v)
      const i = py * W + px
      if (val > buf[i]) buf[i] = val
    }
}

/** Render dabs as one stroke onto the canvas (Photoshop's model: stroke buffer, then composite). */
export function renderStroke(c: Canvas, b: Brush, dabs: Dab[], ctx: RenderContext): void {
  if (dabs.length === 0) return
  const W = c.w, H = c.h
  const tip = makeTip(tipRecipe(b))
  const grainOn = on(b, 'grainOn')
  const grain = grainOn ? makeGrain(grainRecipe(b)) : null
  const adj = grainAdjust(b)
  const gmode = s(b, 'grainMode')
  const eachTip = on(b, 'grainEachTip')
  const gscale = n(b, 'grainScale') * ctx.scale * 1.5
  const noise = on(b, 'noise')
  const purity = n(b, 'purity')

  // bounding box of the stroke
  let bx0 = W, by0 = H, bx1 = 0, by1 = 0
  for (const d of dabs) {
    const r = d.d * 0.75 + 2
    bx0 = Math.min(bx0, d.x - r); by0 = Math.min(by0, d.y - r); bx1 = Math.max(bx1, d.x + r); by1 = Math.max(by1, d.y + r)
  }
  bx0 = Math.max(0, Math.floor(bx0)); by0 = Math.max(0, Math.floor(by0))
  bx1 = Math.min(W - 1, Math.ceil(bx1)); by1 = Math.min(H - 1, Math.ceil(by1))
  if (bx1 < bx0 || by1 < by0) return

  let dual: Float32Array | null = null
  const dualMode = s(b, 'dualMode')
  if (on(b, 'dualOn') && ctx.dual) {
    dual = new Float32Array(W * H)
    const dtip = makeTip(dualRecipe(b))
    for (const dd of ctx.dual) stampMax(dual, W, H, dtip, dd)
  }

  const A = new Float32Array(W * H)
  const C = new Float32Array(W * H * 3)
  const grainAt = (px: number, py: number) => adj(sampleWrap(grain!, px / gscale, py / gscale))

  for (const dab of dabs) {
    const col = dabColour(dab, ctx.fg, ctx.bg, purity)
    const strength = dab.flow * dab.opacity
    if (strength <= 0) continue
    const r = (dab.d / 2) * 1.42
    const cos = Math.cos(dab.angle), sin = Math.sin(dab.angle)
    const k = TIP_RES / dab.d
    const kr = k / Math.max(0.05, dab.round)
    const fx = dab.flipX ? -1 : 1, fy = dab.flipY ? -1 : 1
    for (let py = Math.max(0, Math.floor(dab.y - r)); py <= Math.min(H - 1, Math.ceil(dab.y + r)); py++)
      for (let px = Math.max(0, Math.floor(dab.x - r)); px <= Math.min(W - 1, Math.ceil(dab.x + r)); px++) {
        const dx = px + 0.5 - dab.x, dy = py + 0.5 - dab.y
        const u = fx * (dx * cos + dy * sin) * k + TIP_RES / 2 - 0.5
        const v = fy * (-dx * sin + dy * cos) * kr + TIP_RES / 2 - 0.5
        let val = sample(tip, u, v)
        if (val <= 0.002) continue
        const i = py * W + px
        if (dual) val = textureMode(dualMode, val, dual[i], 1)
        if (grain && eachTip) val = textureMode(gmode, val, grainAt(px, py), dab.depth)
        if (noise) {
          const h = (Math.sin(px * 12.9898 + py * 78.233) * 43758.5453) % 1
          val = clamp01(val + (Math.abs(h) - 0.5) * 2.4 * val * (1 - val))
        }
        const a = val * strength
        if (a <= 0) continue
        A[i] = A[i] * (1 - a) + a
        const j = i * 3
        C[j] = C[j] * (1 - a) + col[0] * a
        C[j + 1] = C[j + 1] * (1 - a) + col[1] * a
        C[j + 2] = C[j + 2] * (1 - a) + col[2] * a
      }
  }

  // texture applied to the whole stroke
  if (grain && !eachTip) {
    const depth = n(b, 'grainDepth')
    for (let py = by0; py <= by1; py++)
      for (let px = bx0; px <= bx1; px++) {
        const i = py * W + px
        if (A[i] > 0) {
          const nv = textureMode(gmode, A[i], grainAt(px, py), depth)
          const f = A[i] > 0 ? nv / A[i] : 0
          A[i] = nv
          C[i * 3] *= f; C[i * 3 + 1] *= f; C[i * 3 + 2] *= f
        }
      }
  }

  // wet edges: paint pools at the edges, centre thins out
  if (on(b, 'wetEdges')) {
    let avg = 0
    for (const d of dabs) avg += d.d
    avg /= dabs.length
    const blurred = boxBlur(A, W, H, bx0, by0, bx1, by1, Math.max(1, Math.round(avg * 0.15)))
    for (let py = by0; py <= by1; py++)
      for (let px = bx0; px <= bx1; px++) {
        const i = py * W + px
        if (A[i] <= 0) continue
        const nv = clamp01(A[i] * 0.5 + Math.max(0, A[i] - blurred[i]) * 1.6)
        const f = nv / A[i]
        A[i] = nv
        C[i * 3] *= f; C[i * 3 + 1] *= f; C[i * 3 + 2] *= f
      }
  }

  const opacity = n(b, 'opacity')
  const buildUp = on(b, 'buildUp')
  const mode = s(b, 'blendMode')
  for (let py = by0; py <= by1; py++)
    for (let px = bx0; px <= bx1; px++) {
      const i = py * W + px
      const a0 = A[i]
      if (a0 <= 0.001) continue
      const alpha = (buildUp ? 1 - (1 - a0) ** 1.6 : a0) * opacity
      const j = i * 3
      for (let ch = 0; ch < 3; ch++) {
        const colc = C[j + ch] / a0
        const base = c.rgb[j + ch]
        c.rgb[j + ch] = base * (1 - alpha) + blend(mode, base, colc) * alpha
      }
    }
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
