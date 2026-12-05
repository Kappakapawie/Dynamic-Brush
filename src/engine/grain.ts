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

/** Repeatable 0..1 from integers (cell ids), so per-cell choices tile with the texture. */
function hash(seed: number, i: number, j: number, k = 0): number {
  const x = Math.sin(i * 127.1 + j * 311.7 + k * 74.7 + (seed % 9973) * 0.137) * 43758.5453
  return x - Math.floor(x)
}
const wrap = (i: number, n: number) => ((i % n) + n) % n
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

/** Jittered-grid cells on a G x G tiling grid: nearest and second distance (in cells) and the nearest cell's id. */
const cellPoints = new Map<string, Float64Array>() // per tile build: the G x G jittered points
function points(seed: number, G: number, jitter: number): Float64Array {
  const key = `${seed}:${G}:${jitter}`
  let p = cellPoints.get(key)
  if (!p) {
    p = new Float64Array(G * G * 2)
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
      p[(j * G + i) * 2] = 0.5 + (hash(seed, i, j, 1) - 0.5) * jitter
      p[(j * G + i) * 2 + 1] = 0.5 + (hash(seed, i, j, 2) - 0.5) * jitter
    }
    cellPoints.set(key, p)
  }
  return p
}

function cells(seed: number, u: number, v: number, G: number, jitter = 1) {
  const pts = points(seed, G, jitter)
  const x = u * G, y = v * G
  const ci = Math.floor(x), cj = Math.floor(y)
  let f1 = 9, f2 = 9, id = 0, dx = 0, dy = 0
  for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
    const i = ci + di, j = cj + dj
    const wi = wrap(i, G), wj = wrap(j, G)
    const px = i + pts[(wj * G + wi) * 2], py = j + pts[(wj * G + wi) * 2 + 1]
    const ex = x - px, ey = y - py
    const d = Math.hypot(ex, ey)
    if (d < f1) { f2 = f1; f1 = d; id = wj * G + wi; dx = ex; dy = ey } else if (d < f2) f2 = d
  }
  return { f1, f2, id, dx, dy }
}

/** Distance from a point to a segment. */
function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const vx = bx - ax, vy = by - ay
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / (vx * vx + vy * vy || 1)))
  return Math.hypot(px - ax - vx * t, py - ay - vy * t)
}

function buildGrain(r: GrainRecipe, N: number): Mask {
  const m = makeMask(N, N)
  const seed = r.seed * 104729 + 3
  const memo = new Map<number, number[][]>() // per-cell shapes worked out once per tile
  cellPoints.clear()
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
        // --- built / urban ---
        case 'brick': {
          // running-bond bricks with sunken mortar and worn faces
          const R = 8, C = 4
          const j = Math.floor(v * R), y = (v * R) % 1
          const x = (u * C + (j % 2) * 0.5) % 1, i = wrap(Math.floor(u * C + (j % 2) * 0.5), C)
          const edge = Math.min(Math.min(x, 1 - x) * C * 3.2, Math.min(y, 1 - y) * R * 1.6)
          val = smooth(0.15, 0.6, edge) * (0.65 + 0.2 * hash(seed, i, j) + 0.15 * fbm(seed, u * 32, v * 32, 2, 32))
          break
        }
        case 'tiles': {
          // square tiles with grout lines and a bevel, each tile its own tone
          const G = 6, x = (u * G) % 1, y = (v * G) % 1
          const e = Math.min(x, 1 - x, y, 1 - y)
          val = smooth(0.03, 0.12, e) * (0.6 + 0.3 * hash(seed, Math.floor(u * G), Math.floor(v * G)) + 0.1 * smooth(0.12, 0.3, e))
          break
        }
        case 'planks': {
          // floor boards: grain along each board, staggered end joints
          const R = 6, j = Math.floor(v * R), y = (v * R) % 1
          const x = (u + hash(seed, j, 0)) % 1
          const joint = Math.min(x, 1 - x) * 40
          const grain = 0.5 + 0.5 * Math.sin((y * 9 + fbm(seed + j, u * 4, y * 2, 3, 4) * 3) * Math.PI * 2)
          val = smooth(0.04, 0.14, Math.min(y, 1 - y)) * smooth(0, 1, joint) * (0.55 + 0.25 * grain + 0.2 * hash(seed, j, 3))
          break
        }
        case 'diamondplate': {
          // steel tread plate: raised lozenges in alternating directions
          const G = 8, i = Math.floor(u * G), j = Math.floor(v * G)
          const x = (u * G) % 1 - 0.5, y = (v * G) % 1 - 0.5
          const s1 = (i + j) % 2 === 0 ? 1 : -1
          const a = (x + s1 * y) * 0.707, b = (x - s1 * y) * 0.707
          const lozenge = 1 - Math.hypot(a / 0.42, b / 0.15)
          val = 0.3 + smooth(0, 0.35, lozenge) * 0.6 + fbm(seed, u * 64, v * 64, 1, 64) * 0.1
          break
        }
        case 'chainlink': {
          // diamond wire fence with over-under crossings
          const K = 7
          const a = ((u + v) * K) % 1, b = (((u - v) * K) % 1 + 1) % 1
          const wa = 1 - Math.min(1, Math.abs(a - 0.5) * 9), wb = 1 - Math.min(1, Math.abs(b - 0.5) * 9)
          val = Math.max(wa, wb * 0.8)
          break
        }
        case 'asphalt': {
          // tar with packed gravel and pits
          const c = cells(seed, u, v, 26)
          const pebble = smooth(0.15, 0.45, 0.5 - c.f1) * (0.5 + 0.5 * hash(seed, c.id, 0))
          const pit = fbm(seed + 2, u * 64, v * 64, 1, 64) < 0.25 ? -0.3 : 0
          val = 0.25 + pebble * 0.6 + fbm(seed + 1, u * 16, v * 16, 2, 16) * 0.2 + pit
          break
        }
        // --- liquid ---
        case 'drips': {
          // paint running down: columns of drips of different lengths with round heads
          const C = 14, i = Math.floor(u * C), x = (u * C) % 1 - 0.5
          const len = 0.25 + 0.6 * hash(seed, i, 1), w = 0.12 + 0.2 * hash(seed, i, 2)
          const y = (v + hash(seed, i, 3)) % 1
          const body = y < len ? smooth(0, 0.08, w * (1 - 0.4 * y / len) - Math.abs(x)) : 0
          const head = smooth(0, 0.1, w * 1.5 - Math.hypot(x, (y - len) * C * 0.9))
          val = Math.max(body, head) * 0.85 + fbm(seed, u * 32, v * 32, 2, 32) * 0.15
          break
        }
        case 'bubbles': {
          // soap bubbles: thin rings of many sizes with a highlight
          const c = cells(seed, u, v, 7)
          const r = 0.18 + 0.27 * hash(seed, c.id, 3)
          const ring = 1 - Math.min(1, Math.abs(c.f1 - r) * 22)
          const shine = smooth(0, 0.05, r * 0.25 - Math.hypot(c.dx + r * 0.4, c.dy + r * 0.4))
          val = Math.max(ring, shine) * 0.9 + fbm(seed, u * 16, v * 16, 2, 16) * 0.1
          break
        }
        case 'splatter': {
          // flung paint: blobs with spatters around them
          const blob = smooth(0.6, 0.64, fbm(seed, u * 5, v * 5, 4, 5))
          const dots = smooth(0.72, 0.76, fbm(seed + 1, u * 24, v * 24, 2, 24))
          val = Math.max(blob, dots)
          break
        }
        case 'oilslick': {
          // thin-film bands that swirl like oil on water
          const f = fbm(seed, u * 3, v * 3, 4, 3) + fbm(seed + 1, u * 6, v * 6, 2, 6) * 0.4
          val = 0.5 + 0.5 * Math.sin(f * Math.PI * 7)
          break
        }
        case 'raindrops': {
          // drops on glass: small domes with a bright rim, many sizes
          const c = cells(seed, u, v, 12)
          const r = 0.1 + 0.32 * hash(seed, c.id, 4) ** 2
          const dome = c.f1 < r ? 0.4 + 0.6 * Math.sqrt(1 - (c.f1 / r) ** 2) : 0
          val = dome + fbm(seed, u * 8, v * 8, 2, 8) * 0.15
          break
        }
        case 'caustics': {
          // light rippling on a pool floor: bright wavy net
          const w1 = fbm(seed + 3, u * 3, v * 3, 2, 3) * 0.5
          const c = worley(seed, u * 5 + w1, v * 5 + w1, 5)
          val = (1 - Math.min(1, (c.f2 - c.f1) * 4)) ** 2
          break
        }
        // --- watercolour washes (decision 0026): smooth pigment patterns, no grit (wet looks are smooth) ---
        case 'wash': {
          // a flat wash that dried a little unevenly: soft mottling
          const f = fbm(seed, u * 3, v * 3, 3, 3)
          val = smooth(0.2, 0.8, f) * 0.7 + fbm(seed + 1, u * 7, v * 7, 2, 7) * 0.3
          break
        }
        case 'wetinwet': {
          // colour dropped into wet paper: soft blotches whose edges gather a little pigment
          const w = fbm(seed + 2, u * 2, v * 2, 2, 2)
          const f = fbm(seed, u * 4 + w * 1.5, v * 4 + w * 1.5, 3, 4)
          val = smooth(0.35, 0.65, f) * 0.75 + (1 - Math.min(1, Math.abs(f - 0.5) * 7)) * 0.25
          break
        }
        case 'backrun': {
          // cauliflower backruns: pale pools ringed by jagged dark tide marks
          const w = fbm(seed + 3, u * 6, v * 6, 3, 6) * 0.6
          const c = worley(seed, u * 4 + w, v * 4 + w, 4)
          val = 0.3 * smooth(0.15, 0.6, c.f1) + 0.7 * (1 - smooth(0, 0.14, c.f2 - c.f1))
          break
        }
        case 'tideline': {
          // drying rings: pigment builds up toward each edge, then drops off
          const f = fbm(seed, u * 3, v * 3, 3, 3)
          const band = (f * 5) % 1
          val = 0.25 + 0.75 * band ** 3
          break
        }
        case 'pigment': {
          // granulating pigment: soft clumps settled in the paper, never grit
          const w = fbm(seed + 4, u * 5, v * 5, 2, 5) * 0.5
          const c = worley(seed, u * 10 + w, v * 10 + w, 10)
          val = (1 - smooth(0, 0.75, c.f1)) * 0.7 + fbm(seed + 1, u * 3, v * 3, 2, 3) * 0.3
          break
        }
        case 'salt': {
          // salt on a wet wash: pale starbursts with feathery spikes
          const c = cells(seed, u, v, 7)
          const spikes = 1 + 0.35 * Math.sin(Math.atan2(c.dy, c.dx) * 7 + hash(seed, c.id, 9) * 6.28)
          const r = (0.12 + 0.22 * hash(seed, c.id, 10)) * spikes
          val = (0.5 + 0.5 * fbm(seed + 5, u * 3, v * 3, 2, 3)) * (1 - 0.75 * (1 - smooth(r * 0.5, r, c.f1)))
          break
        }
        // --- organic / creature ---
        case 'skin': {
          // soft skin: pores and fine criss-cross creases
          const pore = 1 - smooth(0.66, 0.74, valueNoise(seed, u * 44, v * 44, 44))
          const crease = Math.min(Math.abs(Math.sin((u + v + fbm(seed + 1, u * 4, v * 4, 2, 4) * 0.1) * Math.PI * 12)), Math.abs(Math.sin((u - v) * Math.PI * 10)))
          val = 0.35 + 0.3 * pore + 0.2 * smooth(0, 0.25, crease) + fbm(seed + 2, u * 16, v * 16, 2, 16) * 0.15
          break
        }
        case 'feathers': {
          // overlapping rows of feathers with a shaft and chevron barbs
          const R = 5, C = 5
          const j = Math.floor(v * R), y = (v * R) % 1
          const x = (u * C + (j % 2) * 0.5) % 1 - 0.5
          const shape = smooth(0, 0.05, 0.48 * Math.sin(Math.PI * y) ** 0.6 - Math.abs(x))
          const barbs = 0.5 + 0.5 * Math.sin((y - Math.abs(x) * 1.6) * Math.PI * 22)
          const shaft = Math.abs(x) < 0.025 ? 1 : 0
          val = shape * (0.35 + 0.5 * Math.max(barbs, shaft) + 0.15 * (1 - y)) + (1 - shape) * 0.1
          break
        }
        case 'snakeskin': {
          // diamond scales with dark seams and a tone pattern
          const K = 9
          const a = (u + v) * K, b = (u - v) * K
          const fa = ((a % 1) + 1) % 1, fb = ((b % 1) + 1) % 1
          const seam = Math.min(fa, 1 - fa, fb, 1 - fb)
          const id = hash(seed, wrap(Math.floor(a), K), wrap(Math.floor(b), K))
          const band = fbm(seed + 1, u * 3, v * 3, 2, 3)
          val = smooth(0.02, 0.15, seam) * (0.35 + 0.35 * (band > 0.55 ? 1 : 0) + 0.3 * id)
          break
        }
        case 'cells': {
          // living cells under a microscope: walls and dark nuclei
          const c = cells(seed, u, v, 7, 0.8)
          const wall = 1 - smooth(0.02, 0.12, c.f2 - c.f1)
          const nucleus = smooth(0.12, 0.2, c.f1)
          val = 0.45 + 0.45 * wall - 0.4 * (1 - nucleus) + fbm(seed, u * 16, v * 16, 2, 16) * 0.1
          break
        }
        case 'lichen': {
          // crusty rosettes of lichen growing over rock
          const patch = smooth(0.5, 0.56, fbm(seed, u * 5, v * 5, 4, 5))
          const c = worley(seed + 1, u * 30, v * 30, 30)
          const crust = 1 - Math.min(1, c.f1 * 1.4)
          val = patch * (0.5 + 0.5 * crust) + (1 - patch) * 0.2 * fbm(seed + 2, u * 32, v * 32, 2, 32)
          break
        }
        case 'fingerprint': {
          // ridge whorls like a fingerprint
          const f = fbm(seed, u * 2, v * 2, 3, 2) * 1.2 + fbm(seed + 1, u * 4, v * 4, 2, 4) * 0.3
          val = 0.5 + 0.5 * Math.sin(f * Math.PI * 26)
          break
        }
        // --- fantasy / cosmic ---
        case 'stars': {
          // a star field: many faint points, a few bright ones with a cross flare
          const c = cells(seed, u, v, 16)
          const b = hash(seed, c.id, 5) ** 3
          const core = Math.exp(-(c.f1 * c.f1) / (0.004 + 0.02 * b))
          const flare = b > 0.4 ? Math.exp(-Math.abs(c.dx) * 40) * Math.exp(-Math.abs(c.dy) * 4) + Math.exp(-Math.abs(c.dy) * 40) * Math.exp(-Math.abs(c.dx) * 4) : 0
          val = Math.min(1, core * (0.3 + 0.7 * b) + flare * 0.5)
          break
        }
        case 'nebula': {
          // gas clouds with bright filaments
          const w1 = fbm(seed + 1, u * 3, v * 3, 3, 3)
          const f = fbm(seed, u * 4 + w1 * 2, v * 4 + w1 * 2, 5, 4)
          val = f ** 2 + (1 - Math.min(1, Math.abs(f - 0.5) * 12)) * 0.4
          break
        }
        case 'crystals': {
          // faceted crystal: flat-shaded facets with bright edges
          const c = cells(seed, u, v, 6)
          const facet = 0.3 + 0.5 * hash(seed, c.id, 6) + (c.dx * (hash(seed, c.id, 7) - 0.5) + c.dy * (hash(seed, c.id, 8) - 0.5)) * 0.6
          val = Math.max(facet, 1 - smooth(0, 0.05, c.f2 - c.f1))
          break
        }
        case 'glitch': {
          // digital glitch: shifted blocks in horizontal bands and scanlines
          const R = 24, j = Math.floor(v * R)
          const C = 4 + Math.floor(hash(seed, j, 1) * 12)
          const x = (u + hash(seed, j, 2)) % 1
          const block = hash(seed, j, Math.floor(x * C) + 10)
          const scan = (Math.floor(v * 128) % 2) * 0.15
          val = (block > 0.5 ? 0.85 : 0.15 + block * 0.4) - scan
          break
        }
        case 'circuit': {
          // circuit board traces with solder pads
          const G = 12, i = Math.floor(u * G), j = Math.floor(v * G)
          const x = (u * G) % 1, y = (v * G) % 1
          const wi = wrap(i, G), wj = wrap(j, G)
          const h = hash(seed, wi, wj, 1) > 0.45 && Math.abs(y - 0.5) < 0.09
          const vt = hash(seed, wi, wj, 2) > 0.55 && Math.abs(x - 0.5) < 0.09
          const pad = hash(seed, wi, wj, 3) > 0.75 && Math.hypot(x - 0.5, y - 0.5) < 0.22
          const hole = pad && Math.hypot(x - 0.5, y - 0.5) < 0.08
          val = hole ? 0.2 : pad || h || vt ? 0.9 : 0.25 + fbm(seed, u * 32, v * 32, 1, 32) * 0.1
          break
        }
        case 'runes': {
          // rows of made-up glyphs scratched in
          const G = 6, i = wrap(Math.floor(u * G), G), j = wrap(Math.floor(v * G), G)
          const x = (u * G) % 1, y = (v * G) % 1
          const P = [[0.25, 0.2], [0.75, 0.2], [0.5, 0.5], [0.25, 0.8], [0.75, 0.8], [0.5, 0.15], [0.5, 0.85]]
          let segs = memo.get(j * G + i)
          if (!segs) {
            segs = []
            for (let k = 0; k < 4; k++) {
              const a = P[Math.floor(hash(seed, i, j, 20 + k) * P.length)], b = P[Math.floor(hash(seed, i, j, 30 + k) * P.length)]
              if (a !== b) segs.push([a[0], a[1], b[0], b[1]])
            }
            memo.set(j * G + i, segs)
          }
          let d = 9
          for (const g of segs) d = Math.min(d, segDist(x, y, g[0], g[1], g[2], g[3]))
          val = 0.2 + 0.7 * (1 - smooth(0.03, 0.07, d)) + fbm(seed, u * 32, v * 32, 2, 32) * 0.1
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
