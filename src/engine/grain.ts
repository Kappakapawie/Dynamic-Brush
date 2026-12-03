import { type Brush, n, on, s } from './brush'
import { makeMask, type Mask } from './mask'
import { fbm } from './noise'

export const GRAIN_RES = 128

export type GrainRecipe = { type: string; seed: number }

export function grainRecipe(b: Brush): GrainRecipe {
  return { type: s(b, 'grainType'), seed: n(b, 'grainSeed') }
}

const cache = new Map<string, Mask>()

/** Seamless grain texture, 1 = high point (takes paint). Cached by recipe. */
export function makeGrain(r: GrainRecipe, res = GRAIN_RES): Mask {
  const key = `${r.type}:${r.seed}:${res}`
  const hit = cache.get(key)
  if (hit) return hit
  const m = buildGrain(r, res)
  if (cache.size > 100) cache.clear()
  cache.set(key, m)
  return m
}

function buildGrain(r: GrainRecipe, N: number): Mask {
  const m = makeMask(N, N)
  const seed = r.seed * 104729 + 3
  for (let iy = 0; iy < N; iy++) {
    for (let ix = 0; ix < N; ix++) {
      const u = ix / N
      const v = iy / N
      let val: number
      switch (r.type) {
        case 'canvas': {
          const weave = 0.5 + 0.25 * Math.sin(u * Math.PI * 2 * 24) * Math.sin(v * Math.PI * 2 * 24)
          val = weave * 0.7 + fbm(seed, u * 32, v * 32, 2, 32) * 0.3
          break
        }
        case 'sponge': {
          const f = fbm(seed, u * 8, v * 8, 4, 8)
          val = Math.min(1, Math.max(0, (f - 0.38) * 3.2))
          break
        }
        case 'concrete': {
          const big = fbm(seed, u * 4, v * 4, 3, 4)
          const fine = fbm(seed + 1, u * 32, v * 32, 2, 32)
          const pits = fbm(seed + 2, u * 16, v * 16, 2, 16) < 0.32 ? 0.15 : 1
          val = (big * 0.5 + fine * 0.5) * pits
          break
        }
        case 'fibre': {
          val = fbm(seed, u * 4, v * 48, 3, 4)
          val = val * 0.8 + fbm(seed + 1, u * 64, v * 64, 1, 64) * 0.2
          break
        }
        default: {
          // paper
          val = fbm(seed, u * 16, v * 16, 4, 16) * 0.75 + fbm(seed + 1, u * 64, v * 64, 1, 64) * 0.25
        }
      }
      m.data[iy * N + ix] = val
    }
  }
  // normalise to 0..1
  let lo = Infinity, hi = -Infinity
  for (const x of m.data) { lo = Math.min(lo, x); hi = Math.max(hi, x) }
  const span = hi - lo || 1
  for (let i = 0; i < m.data.length; i++) m.data[i] = (m.data[i] - lo) / span
  return m
}

/** Grain value with the brush's brightness, contrast and invert applied. */
export function grainAdjust(b: Brush): (t: number) => number {
  const br = n(b, 'grainBrightness')
  const ct = n(b, 'grainContrast')
  const inv = on(b, 'grainInvert')
  const k = 1 + ct * 2
  return (t) => {
    let x = inv ? 1 - t : t
    x = (x - 0.5) * k + 0.5 + br
    return x < 0 ? 0 : x > 1 ? 1 : x
  }
}
