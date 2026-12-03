import { type Brush, n, on, s } from './brush'
import { makeMask, type Mask } from './mask'
import { fbm, worley } from './noise'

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
        case 'watercolour': {
          // cold-press paper: soft rounded bumps plus fine tooth
          const c = worley(seed, u * 12, v * 12, 12)
          val = (1 - Math.min(1, c.f1 * 1.3)) * 0.55 + fbm(seed + 1, u * 16, v * 16, 3, 16) * 0.3 + fbm(seed + 2, u * 64, v * 64, 1, 64) * 0.15
          break
        }
        case 'burlap': {
          // coarse over-under weave of uneven threads
          const K = 16
          const fu = (u * K) % 1, fv = (v * K) % 1
          const over = (Math.floor(u * K) + Math.floor(v * K)) % 2 === 0
          const thread = over ? Math.sin(Math.PI * fv) : Math.sin(Math.PI * fu)
          const along = over ? Math.sin(Math.PI * fu) ** 0.3 : Math.sin(Math.PI * fv) ** 0.3
          val = thread * along * (0.7 + 0.3 * fbm(seed, u * 32, v * 32, 2, 32)) + fbm(seed + 3, u * 64, v * 64, 1, 64) * 0.15
          break
        }
        case 'cardboard': {
          // corrugated ridges under a speckled fibre surface
          const ridge = 0.5 + 0.5 * Math.sin(v * Math.PI * 2 * 10)
          const speck = fbm(seed + 1, u * 64, v * 64, 1, 64) > 0.72 ? 0.25 : 0
          val = ridge * 0.45 + fbm(seed, u * 32, v * 4, 3, 4) * 0.4 + 0.15 - speck
          break
        }
        case 'bark': {
          // vertical plates split by deep, wandering cracks
          const wob = fbm(seed + 5, u * 4, v * 4, 3, 4) * 0.8
          const c = worley(seed, u * 5 + wob, v * 2, 0)
          const c2 = worley(seed, ((u * 5 + wob) % 5 + 5) % 5, v * 2, 5)
          const edge = Math.min(c.f2 - c.f1, c2.f2 - c2.f1)
          const crack = Math.min(1, edge * 4)
          val = crack * (0.55 + 0.45 * fbm(seed + 1, u * 4, v * 32, 3, 4))
          break
        }
        case 'wood': {
          // growth rings with long fibres
          const ring = (u * 6 + fbm(seed, u * 4, v * 4, 3, 4) * 2.5) % 1
          val = 0.35 + 0.45 * Math.abs(Math.sin(ring * Math.PI)) ** 3 + fbm(seed + 1, u * 64, v * 8, 2, 8) * 0.2
          break
        }
        case 'stone': {
          // rounded pebbles with dark seams and a gritty face
          const c = worley(seed, u * 6, v * 6, 6)
          const dome = 1 - Math.min(1, c.f1 * 1.15)
          const seam = Math.min(1, (c.f2 - c.f1) * 6)
          val = (dome * 0.6 + 0.4) * seam * (0.7 + 0.3 * fbm(seed + 1, u * 32, v * 32, 2, 32))
          break
        }
        case 'sand': {
          const grit = fbm(seed, u * 64, v * 64, 2, 64)
          val = grit * 0.7 + fbm(seed + 1, u * 8, v * 8, 2, 8) * 0.3 + (fbm(seed + 2, u * 64, v * 64, 1, 64) > 0.78 ? 0.3 : 0)
          break
        }
        case 'cracked': {
          // dry earth: flat plates, sharp cracks
          const w = fbm(seed + 4, u * 4, v * 4, 2, 4) * 0.5
          const c = worley(seed, u * 5 + w, v * 5 + w, 5)
          val = (c.f2 - c.f1 < 0.06 ? 0.05 : 0.75) + fbm(seed + 1, u * 32, v * 32, 2, 32) * 0.25
          break
        }
        case 'crosshatch':
        case 'hatching': {
          // pen lines at 45 degrees (and -45 for crosshatch), slightly uneven
          const K = 16
          const line = (t: number) => Math.max(0, 1 - Math.abs(((t % 1) + 1) % 1 - 0.5) * 2 * 2.2)
          const jit = 0.75 + 0.25 * fbm(seed, u * 8, v * 8, 2, 8)
          const a = line((u + v) * K + fbm(seed + 1, u * 4, v * 4, 2, 4) * 0.4)
          const b = r.type === 'crosshatch' ? line((u - v) * K + fbm(seed + 2, u * 4, v * 4, 2, 4) * 0.4) : 0
          val = Math.max(a, b) * jit
          break
        }
        case 'stipple': {
          // ink dots of varying size
          const c = worley(seed, u * 20, v * 20, 20)
          const rad = 0.22 + 0.18 * fbm(seed + 1, u * 4, v * 4, 2, 4)
          val = c.f1 < rad ? 1 : Math.max(0, 1 - (c.f1 - rad) * 12)
          break
        }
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
