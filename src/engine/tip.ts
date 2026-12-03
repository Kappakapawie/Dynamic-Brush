import { type Brush, n, s } from './brush'
import { makeMask, type Mask } from './mask'
import { fbm, valueNoise } from './noise'

export const TIP_RES = 128

export type TipRecipe = {
  form: string
  hardness: number
  roughness: number
  porosity: number
  detail: number
  seed: number
}

export function tipRecipe(b: Brush): TipRecipe {
  return {
    form: s(b, 'tipForm'),
    hardness: n(b, 'tipHardness'),
    roughness: n(b, 'tipRoughness'),
    porosity: n(b, 'tipPorosity'),
    detail: n(b, 'tipDetail'),
    seed: n(b, 'tipSeed'),
  }
}

export function dualRecipe(b: Brush): TipRecipe {
  return {
    form: s(b, 'dualForm'),
    hardness: 0.6,
    roughness: n(b, 'dualRoughness'),
    porosity: 0.3,
    detail: 4,
    seed: n(b, 'dualSeed'),
  }
}

const smoothstep = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)))
  return t * t * (3 - 2 * t)
}

const cache = new Map<string, Mask>()

/** Procedural texture tip, `res` square (TIP_RES; less for quick drafts), 1 = paint. Cached by recipe. */
export function makeTip(r: TipRecipe, res = TIP_RES): Mask {
  const key = JSON.stringify(r) + res
  const hit = cache.get(key)
  if (hit) return hit
  const m = buildTip(r, res)
  if (cache.size > 400) cache.clear()
  cache.set(key, m)
  return m
}

function buildTip(r: TipRecipe, N: number): Mask {
  const m = makeMask(N, N)
  const seed = r.seed * 7919 + 17
  const soft = (1 - r.hardness) * 0.7 + 0.03
  const detail = r.detail
  for (let iy = 0; iy < N; iy++) {
    for (let ix = 0; ix < N; ix++) {
      const x = ((ix + 0.5) / N) * 2 - 1
      const y = ((iy + 0.5) / N) * 2 - 1
      let px = x
      let py = y
      if (r.form === 'ellipse') py = y / 0.55
      if (r.form === 'splotch') {
        // domain warp for an irregular blob
        px += (fbm(seed + 3, x * 1.5 + 5, y * 1.5, 3) - 0.5) * 0.7
        py += (fbm(seed + 4, x * 1.5, y * 1.5 + 5, 3) - 0.5) * 0.7
      }
      const rad = Math.hypot(px, py)
      const theta = Math.atan2(py, px)
      let R = 0.86
      if (r.form === 'torn') {
        R *= 1 - 0.35 * valueNoise(seed + 9, (theta + Math.PI) * 1.6, 0.5, 10)
      }
      // rough edge: radius wobbles with noise
      R += r.roughness * (fbm(seed + 1, x * detail + 11, y * detail + 7, 4) - 0.5) * 0.6
      let v = smoothstep(R, R - soft, rad)
      if (r.form === 'bristly') {
        const lines = fbm(seed + 5, x * 1.2, y * 14 * (detail / 3), 3)
        v *= smoothstep(0.35, 0.55, lines)
      }
      if (r.form === 'grainy') {
        const g = fbm(seed + 6, x * detail * 4, y * detail * 4, 3)
        v *= smoothstep(0.3, 0.6, g)
      }
      if (r.porosity > 0) {
        const holes = fbm(seed + 2, x * detail * 1.5 + 3, y * detail * 1.5 + 1, 4)
        const t = r.porosity * 0.75
        v *= 1 - r.porosity * (1 - smoothstep(t - 0.12, t + 0.12, holes))
      }
      m.data[iy * N + ix] = v
    }
  }
  return m
}

/** The tip as Photoshop would store it: cropped to its painted bounds plus a margin. */
export function croppedTip(r: TipRecipe): Mask {
  const t = makeTip(r)
  let x0 = t.w, y0 = t.h, x1 = -1, y1 = -1
  for (let y = 0; y < t.h; y++)
    for (let x = 0; x < t.w; x++)
      if (t.data[y * t.w + x] > 0.004) {
        x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y)
      }
  if (x1 < 0) return t
  x0 = Math.max(0, x0 - 1); y0 = Math.max(0, y0 - 1); x1 = Math.min(t.w - 1, x1 + 1); y1 = Math.min(t.h - 1, y1 + 1)
  const out = makeMask(x1 - x0 + 1, y1 - y0 + 1)
  for (let y = 0; y < out.h; y++)
    for (let x = 0; x < out.w; x++) out.data[y * out.w + x] = t.data[(y + y0) * t.w + x + x0]
  return out
}
