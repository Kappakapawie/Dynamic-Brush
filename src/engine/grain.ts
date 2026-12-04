import { type Brush, n, on, s } from './brush'
import { makeMask, type Mask } from './mask'
import { fbm, valueNoise, worley } from './noise'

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
          // vertical plates split by deep, wandering cracks (seamless: every part repeats with the tile)
          const wob = fbm(seed + 5, u * 4, v * 4, 3, 4) * 0.8
          const cu = u * 6 + wob
          const col = ((Math.floor(cu) % 6) + 6) % 6
          const x = ((cu % 1) + 1) % 1
          const y = (v * 3 + valueNoise(seed + 6, col, 0, 6) * 3) % 1
          const crack = Math.min(1, Math.min(x, 1 - x) * 9) * Math.min(1, Math.min(y, 1 - y) * 14)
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
        case 'coldpress': {
          // rough cold-press: big soft domes and a strong tooth
          const c = worley(seed, u * 6, v * 6, 6)
          val = (1 - Math.min(1, c.f1 * 1.1)) * 0.45 + fbm(seed + 1, u * 16, v * 16, 3, 16) * 0.35 + fbm(seed + 2, u * 64, v * 64, 1, 64) * 0.2
          break
        }
        case 'laid': {
          // laid paper: fine horizontal laid lines and a few vertical chain lines
          const chain = Math.abs(((u * 4) % 1) - 0.5) > 0.46 ? -0.3 : 0
          val = 0.5 + 0.22 * Math.sin(v * Math.PI * 2 * 40) + chain + fbm(seed, u * 16, v * 16, 3, 16) * 0.28
          break
        }
        case 'wrinkled': {
          // crumpled paper: sharp ridges and folds
          const f = fbm(seed, u * 4, v * 4, 4, 4)
          const ridge = 1 - Math.abs(f * 2 - 1)
          val = ridge ** 2 * 0.75 + fbm(seed + 1, u * 32, v * 32, 2, 32) * 0.25
          break
        }
        case 'handmade': {
          // handmade paper: crossing fibres and flecks
          const fib = Math.max(fbm(seed, u * 48, v * 4, 2, 4), fbm(seed + 1, u * 4, v * 48, 2, 4))
          const c = worley(seed + 2, u * 16, v * 16, 16)
          const fleck = c.f1 < 0.12 ? (valueNoise(seed + 3, Math.floor(u * 16), Math.floor(v * 16), 16) > 0.5 ? 0.35 : -0.35) : 0
          val = fib * 0.6 + fbm(seed + 4, u * 16, v * 16, 3, 16) * 0.4 + fleck
          break
        }
        case 'linen': {
          // irregular plain weave with thick and thin threads (slubs)
          const slubU = 0.6 + 0.4 * fbm(seed, u * 2, v * 32, 2, 2)
          const slubV = 0.6 + 0.4 * fbm(seed + 1, u * 32, v * 2, 2, 2)
          const hor = Math.abs(Math.sin(Math.PI * v * 32)) ** (1 / slubV)
          const ver = Math.abs(Math.sin(Math.PI * u * 32)) ** (1 / slubU)
          val = hor * 0.5 + ver * 0.5 + fbm(seed + 2, u * 64, v * 64, 1, 64) * 0.15
          break
        }
        case 'denim': {
          // twill: diagonal ribs over vertical threads
          const t = u * 48 + v * 16
          const rib = 1 - Math.abs(((t % 1) + 1) % 1 - 0.5) * 2
          val = rib ** 1.5 * 0.65 + fbm(seed, u * 64, v * 4, 2, 4) * 0.35
          break
        }
        case 'felt': {
          // matted short hairs: fine ridged noise, low contrast
          const f = fbm(seed, u * 32, v * 32, 3, 32)
          val = 0.35 + (1 - Math.abs(f * 2 - 1)) * 0.4 + fbm(seed + 1, u * 8, v * 8, 2, 8) * 0.25
          break
        }
        case 'knit': {
          // rows of V-shaped stitches
          const x = (u * 12) % 1 - 0.5
          const y = (v * 16 + Math.abs(x) * 1.3) % 1
          val = Math.sin(Math.PI * y) * (1 - Math.abs(x) * 1.2) * (0.8 + 0.2 * fbm(seed, u * 24, v * 24, 2, 24))
          break
        }
        case 'mesh': {
          // a net: thick cords on a square grid, knots where they cross, holes between
          const cu = Math.abs(((u * 10) % 1) - 0.5), cv = Math.abs(((v * 10) % 1) - 0.5)
          const cord = Math.max(cu > 0.38 ? 1 : 0, cv > 0.38 ? 1 : 0)
          const knot = cu > 0.3 && cv > 0.3 ? 1 : 0
          val = Math.max(cord * 0.8, knot) * (0.8 + 0.2 * fbm(seed, u * 32, v * 32, 2, 32))
          break
        }
        case 'leaf': {
          // leaf veins: raised main veins and a finer network between them
          const c = worley(seed, u * 5, v * 5, 5)
          const c2 = worley(seed + 1, u * 16, v * 16, 16)
          const main = Math.max(0, 1 - (c.f2 - c.f1) * 14)
          const fine = Math.max(0, 1 - (c2.f2 - c2.f1) * 10)
          val = 0.25 + Math.max(main * 0.75, fine * 0.4) + fbm(seed + 2, u * 32, v * 32, 2, 32) * 0.1
          break
        }
        case 'grass': {
          // upright blades of different heights, swaying a little
          const sway = fbm(seed, u * 4, v * 2, 2, 2) * 0.6
          const cu = u * 24 + sway
          const col = ((Math.floor(cu) % 24) + 24) % 24
          const x = (cu % 1 + 1) % 1
          const h = (v + valueNoise(seed + 1, col, 0, 24)) % 1
          val = Math.max(0, 1 - Math.abs(x - 0.5) * (2 + 4 * (1 - h))) * (0.3 + 0.7 * h)
          break
        }
        case 'fur': {
          // flowing strands of hair
          const t = u * 40 + fbm(seed, u * 3, v * 3, 3, 3) * 8
          val = Math.abs(Math.sin(Math.PI * t)) ** 2 * (0.55 + 0.45 * fbm(seed + 1, u * 8, v * 48, 2, 8))
          break
        }
        case 'cork': {
          // pressed granules with dark pores
          const c = worley(seed, u * 18, v * 18, 18)
          const pore = fbm(seed + 2, u * 64, v * 64, 1, 64) < 0.25 ? -0.4 : 0
          val = (1 - Math.min(1, c.f1)) * 0.55 + fbm(seed + 1, u * 24, v * 24, 2, 24) * 0.45 + pore
          break
        }
        case 'coral': {
          // foam: bubbles of two sizes with thin raised walls
          const a = worley(seed, u * 8, v * 8, 8), b = worley(seed + 1, u * 20, v * 20, 20)
          val = Math.max(1 - Math.min(1, (a.f2 - a.f1) * 6), 0.7 * (1 - Math.min(1, (b.f2 - b.f1) * 5)))
          break
        }
        case 'marble': {
          // light stone with thin dark veins
          const t = u * 4 + v * 2 + fbm(seed, u * 4, v * 4, 4, 4) * 5
          val = 0.9 - 0.75 * (1 - Math.abs(Math.sin(Math.PI * t))) ** 10 - fbm(seed + 1, u * 16, v * 16, 2, 16) * 0.1
          break
        }
        case 'granite': {
          // speckled crystals in three tones
          const f = fbm(seed, u * 48, v * 48, 2, 48)
          const c = worley(seed + 1, u * 24, v * 24, 24)
          val = (f < 0.4 ? 0.15 : f < 0.6 ? 0.55 : 0.9) * 0.75 + (1 - Math.min(1, c.f1)) * 0.25
          break
        }
        case 'rust': {
          // blotchy corrosion patches with pits and flakes
          const f = fbm(seed, u * 6, v * 6, 4, 6)
          const patch = Math.min(1, Math.max(0, (f - 0.42) * 5))
          const pit = fbm(seed + 1, u * 64, v * 64, 1, 64) > 0.72 ? 0.3 : 0
          val = 0.3 + patch * 0.45 - pit + fbm(seed + 2, u * 32, v * 32, 2, 32) * 0.25
          break
        }
        case 'terrazzo': {
          // stone chips of different tones set in a smooth ground
          const c = worley(seed, u * 7, v * 7, 7)
          const chip = c.f1 < 0.2 + 0.15 * fbm(seed + 1, u * 7, v * 7, 1, 7)
          val = chip ? 0.1 + 0.9 * fbm(seed + 2, u * 21, v * 21, 1, 21) : 0.6 + fbm(seed + 3, u * 32, v * 32, 2, 32) * 0.15
          break
        }
        case 'plaster': {
          // trowelled plaster: layered smooth sweeps with sharp edges
          const f = fbm(seed, u * 3, v * 3, 3, 3) * 4
          const step = f % 1
          val = 0.35 + 0.4 * step ** 3 + fbm(seed + 1, u * 32, v * 32, 2, 32) * 0.25
          break
        }
        case 'halftone': {
          // printed dots on a grid, their size following a soft image
          const x = (u * 20) % 1 - 0.5, y = (v * 20) % 1 - 0.5
          const rad = 0.12 + 0.32 * fbm(seed, u * 2, v * 2, 2, 2)
          const d = Math.hypot(x, y)
          val = d < rad ? 1 : Math.max(0, 1 - (d - rad) * 20)
          break
        }
        case 'woodcut': {
          // gouged parallel lines, wavy, thick and thin, hard-edged
          const t = v * 20 + fbm(seed, u * 3, v * 3, 3, 3) * 3
          const thr = 0.35 + 0.45 * fbm(seed + 1, u * 4, v * 4, 2, 4)
          val = Math.abs(Math.sin(Math.PI * t)) > thr ? 1 : 0.05
          break
        }
        case 'ripples': {
          // rings spreading from a few drops
          const c = worley(seed, u * 4, v * 4, 4)
          val = 0.5 + 0.5 * Math.cos(Math.PI * 2 * c.f1 * 5) * Math.max(0.2, 1 - c.f1 * 0.7)
          break
        }
        case 'scales': {
          // overlapping fish scales in offset rows
          const row = Math.floor(v * 12)
          const x = (u * 10 + (row % 2) * 0.5) % 1, y = (v * 12) % 1
          const d = Math.hypot(x - 0.5, y)
          val = d < 0.55 ? 0.35 + 0.65 * (d / 0.55) ** 2 : 0.2
          break
        }
        case 'honeycomb': {
          // cells in a hexagonal pattern with raised walls
          let f1 = 9, f2 = 9
          const R = 10, C = 8
          const j0 = Math.floor(v * R)
          for (let dj = -1; dj <= 1; dj++) {
            const j = j0 + dj
            const off = (((j % 2) + 2) % 2) * 0.5
            const i0 = Math.floor(u * C - off)
            for (let di = -1; di <= 1; di++) {
              const px = (i0 + di + off) / C, py = (j + 0.5) / R
              let dx = Math.abs(u - px), dy = Math.abs(v - py)
              dx = Math.min(dx, 1 - dx) * C; dy = Math.min(dy, 1 - dy) * R * 0.87
              const d = Math.hypot(dx, dy)
              if (d < f1) { f2 = f1; f1 = d } else if (d < f2) f2 = d
            }
          }
          val = 1 - Math.min(1, (f2 - f1) * 6) * 0.8 + fbm(seed, u * 32, v * 32, 2, 32) * 0.1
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
