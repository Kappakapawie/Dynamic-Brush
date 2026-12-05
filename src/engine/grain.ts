import { type Brush, n, on, s } from './brush'
import { makeMask, type Mask, sampleWrap } from './mask'
import { fbm, valueNoise, worley } from './noise'
import { SCAN_RES, SCANS } from './scans'

export const GRAIN_RES = 128

export type MixRecipe = { type: string; seed: number; mode: string; invert: boolean; amount: number; scale: number }
export type GrainRecipe = { type: string; seed: number; mix?: MixRecipe }

/** The second texture's size, snapped to whole steps (½, 1, 2, 3, 4) so the merged tile repeats seamlessly. */
export function mixStep(x: number): number {
  return x < 0.75 ? 0.5 : Math.min(4, Math.max(1, Math.round(x)))
}

export function grainRecipe(b: Brush): GrainRecipe {
  const r: GrainRecipe = { type: s(b, 'grainType'), seed: n(b, 'grainSeed') }
  // spec 008: a second texture; off (or a brush saved without it) is exactly the single texture
  if (b.mixOn === true && typeof b.mixType === 'string' && ((b.mixAmount as number) ?? 0.5) > 0) {
    r.mix = { type: b.mixType, seed: (b.mixSeed as number) ?? 0, mode: (b.mixMode as string) ?? 'multiply', invert: !!b.mixInvert, amount: (b.mixAmount as number) ?? 0.5, scale: mixStep((b.mixScale as number) ?? 1) }
  }
  return r
}

/** How many single-texture tiles one tile of this recipe spans (a bigger second texture needs a bigger tile). */
export function grainSpan(r: GrainRecipe): number {
  return r.mix ? Math.max(1, r.mix.scale) : 1
}

const cache = new Map<string, Mask>()

/** Seamless grain texture, 1 = high point (takes paint). Cached by recipe. */
export function makeGrain(r: GrainRecipe, res = GRAIN_RES): Mask {
  const mx = r.mix
  const key = `${r.type}:${r.seed}:${res}` + (mx ? `|${mx.type}:${mx.seed}:${mx.mode}:${mx.invert}:${mx.amount}:${mx.scale}` : '')
  const hit = cache.get(key)
  if (hit) return hit
  const m = mx ? mixGrain(makeGrain({ type: r.type, seed: r.seed }, res), makeGrain({ type: mx.type, seed: mx.seed }, res), mx, r.seed) : buildGrain(r, res)
  if (cache.size > 100) cache.clear()
  cache.set(key, m)
  return m
}

/**
 * Two textures merged into one seamless tile (spec 008). The tile spans max(1, scale) copies of
 * the first texture, so the second can be up to four times as big and still repeat cleanly.
 *  - multiply: both at once; overlay: the second deepens the first's contrast;
 *  - bigsmall: the first's large shapes with the second as fine surface detail on top;
 *  - inside: the second only in the first's high parts (low parts when inverted);
 *  - morph: a sharpened in-between of the two shapes;
 *  - collage: pieces of the second cut out with scissors (straight edges) or torn, turned at
 *    random and pasted over the first, with a pale paper edge and a soft shadow.
 */
function mixGrain(A: Mask, B: Mask, mx: MixRecipe, seed: number): Mask {
  const N = A.w, span = Math.max(1, mx.scale), T = N * span, t = mx.amount
  const m = makeMask(T, T)
  const fb = 1 / mx.scale // B texels per tile pixel
  const S = seed * 7919 + 11
  const G = 3 * span // collage pieces per tile side
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const a = A.data[(y % N) * N + (x % N)]
    let v: number
    if (mx.mode === 'collage') {
      // torn pieces wobble their outline; cut ones keep the straight Voronoi edges
      const u = x / T, w = y / T
      const torn = hash(S, 1, 1) < 0.5 ? 0 : 0.35 / G
      const du = torn ? (fbm(S + 1, u * 4 * span, w * 4 * span, 3, 4 * span) - 0.5) * torn : 0
      const dv = torn ? (fbm(S + 2, u * 4 * span, w * 4 * span, 3, 4 * span) - 0.5) * torn : 0
      const c = cells(S, ((u + du) % 1 + 1) % 1, ((w + dv) % 1 + 1) % 1, G, 0.9)
      const on = hash(S, c.id, 3) < 0.25 + 0.6 * t
      const edge = c.f2 - c.f1
      if (on) {
        // each piece is its own clipping: the second texture turned and shifted per piece
        const ang = hash(S, c.id, 4) * Math.PI * 2, ca = Math.cos(ang), sa = Math.sin(ang)
        // measured from the piece's own centre, so a piece crossing the tile edge stays whole
        const px = (c.dx * T / G) * fb, py = (c.dy * T / G) * fb
        const b = sampleWrap(B, px * ca - py * sa + hash(S, c.id, 5) * N, px * sa + py * ca + hash(S, c.id, 6) * N)
        v = edge < 0.05 ? 0.95 : b // the pale cut edge of the paper
      } else v = a * (edge < 0.08 && hash(S, c.id, 3) >= 0.25 + 0.6 * t ? 0.75 + edge * 3 : 1)
    } else {
      const b = sampleWrap(B, x * fb, y * fb)
      switch (mx.mode) {
        case 'overlay': { const o = a < 0.5 ? 2 * a * b : 1 - 2 * (1 - a) * (1 - b); v = a + (o - a) * t; break }
        case 'bigsmall': v = a * (1 - 0.4 * t) + (b - 0.5) * t * (0.4 + 0.6 * a); break
        case 'inside': { const k = smooth(0.4, 0.7, mx.invert ? 1 - a : a) * t; v = a * (1 - k) + b * k; break }
        case 'morph': v = smooth(0.25, 0.75, a * (1 - t) + b * t); break
        default: v = a * (1 - t + t * b) // multiply
      }
    }
    m.data[y * T + x] = v
  }
  let lo = Infinity, hi = -Infinity
  for (const x of m.data) { lo = Math.min(lo, x); hi = Math.max(hi, x) }
  const sp = hi - lo || 1
  for (let i = 0; i < m.data.length; i++) m.data[i] = (m.data[i] - lo) / sp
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

const ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
const scanCache = new Map<string, Float32Array>()

/**
 * A real texture from a photo scan (spec 008). The variation turns, mirrors and shifts the
 * scan (all of which keep it seamless); smaller tiles average whole blocks of it.
 */
function scanGrain(type: string, seed: number, N: number): Mask {
  let px = scanCache.get(type)
  if (!px) {
    const src = SCANS[type]
    px = new Float32Array(SCAN_RES * SCAN_RES)
    for (let i = 0; i < px.length; i++) px[i] = ALPHA.indexOf(src[i]) / 63
    scanCache.set(type, px)
  }
  const S = SCAN_RES, h = Math.abs(Math.floor(seed)) >>> 0
  const turn = h % 8, ox = (h >>> 3) % S, oy = (h >>> 10) % S
  const at = (x: number, y: number) => {
    let u = x, v = y
    if (turn & 1) u = S - 1 - u
    if (turn & 2) v = S - 1 - v
    if (turn & 4) [u, v] = [v, u]
    return px![((v + oy) % S) * S + ((u + ox) % S)]
  }
  const m = makeMask(N, N), k = Math.max(1, Math.round(S / N))
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let sum = 0
    for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) sum += at((x * k + i) % S, (y * k + j) % S)
    m.data[y * N + x] = sum / (k * k)
  }
  return m
}

/**
 * Paper tooth for dry media (spec 009): a real paper scan repeated `k` times per tile so its
 * grain gets that much finer, with its heights spread evenly over 0..1. In Height mode the share
 * of the tooth a dab fills then follows its flow (pressure) evenly, whatever the paper.
 */
const TOOTH: Record<string, [string, number]> = { tooth: ['paper', 1], coldtooth: ['coldpress', 3], laidtooth: ['laid', 2], roughtooth: ['watercolour', 2] }

function toothGrain(type: string, seed: number, N: number): Mask {
  const [src, k] = TOOTH[type]
  const base = scanGrain(src, seed, N)
  const m = makeMask(N, N)
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let sum = 0
    for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) sum += base.data[((y * k + j) % N) * N + ((x * k + i) % N)]
    m.data[y * N + x] = sum / (k * k)
  }
  // keep only the tooth: take away the paper's large-scale shading (a wrapped box blur)
  const R = Math.max(2, Math.round(N / 24)), tmp = new Float32Array(N * N), low = new Float32Array(N * N)
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let a = 0
    for (let d = -R; d <= R; d++) a += m.data[y * N + ((x + d + N) % N)]
    tmp[y * N + x] = a / (2 * R + 1)
  }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let a = 0
    for (let d = -R; d <= R; d++) a += tmp[((y + d + N) % N) * N + x]
    low[y * N + x] = a / (2 * R + 1)
  }
  for (let i = 0; i < N * N; i++) m.data[i] -= low[i]
  // even out the heights: rank every texel (ties keep their order, so it stays deterministic)
  const order = Array.from(m.data.keys()).sort((a, b) => m.data[a] - m.data[b] || a - b)
  const out = makeMask(N, N)
  order.forEach((idx, rank) => { out.data[idx] = (rank + 0.5) / order.length })
  return out
}

function buildGrain(r: GrainRecipe, N: number): Mask {
  if (TOOTH[r.type]) return toothGrain(r.type, r.seed, N)
  if (SCANS[r.type]) return scanGrain(r.type, r.seed, N)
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
        case 'cells': {
          // living cells under a microscope: walls and dark nuclei
          const c = cells(seed, u, v, 7, 0.8)
          const wall = 1 - smooth(0.02, 0.12, c.f2 - c.f1)
          const nucleus = smooth(0.12, 0.2, c.f1)
          val = 0.45 + 0.45 * wall - 0.4 * (1 - nucleus) + fbm(seed, u * 16, v * 16, 2, 16) * 0.1
          break
        }
        case 'fingerprint': {
          // ridge whorls like a fingerprint
          const f = fbm(seed, u * 2, v * 2, 3, 2) * 1.2 + fbm(seed + 1, u * 4, v * 4, 2, 4) * 0.3
          val = 0.5 + 0.5 * Math.sin(f * Math.PI * 26)
          break
        }
        // --- more real surfaces (spec 008) ---
        case 'hair': {
          // long, gently waving strands of hair
          const phase = u * 48 + fbm(seed, u * 3, v * 3, 3, 3) * 5
          const strand = 0.5 + 0.5 * Math.sin(Math.PI * 2 * phase)
          val = strand ** 1.5 * (0.55 + 0.45 * fbm(seed + 1, u * 48, v * 4, 2, 4)) + fbm(seed + 2, u * 6, v * 6, 2, 6) * 0.2
          break
        }
        case 'fishscales': {
          // fish scales: overlapping rounded scales in offset rows, a sheen on each
          const G = 10, j = Math.floor(v * G)
          const x = u * G + (j % 2) * 0.5, cx = (x % 1) - 0.5, cy = (v * G) % 1
          const d = Math.hypot(cx, cy * 0.9)
          const d2 = Math.hypot(((x + 0.5) % 1) - 0.5, cy - 1)
          const front = d2 < 0.62 ? d2 : d
          val = (1 - smooth(0.5, 0.62, front)) * (0.4 + 0.5 * (1 - front)) + (1 - smooth(0, 0.05, Math.abs(front - 0.56))) * 0.25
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
        // --- dream: spacey, made-up textures (spec 008) ---
        case 'aurora': {
          // aurora curtains: bright folded rays fading downward
          const fold = fbm(seed + 1, u * 2, v * 2, 3, 2) * 4
          const ray = (0.5 + 0.5 * Math.sin(Math.PI * 2 * (u * 6 + fold))) ** 3
          val = ray * (0.35 + 0.65 * fbm(seed + 2, u * 24, v * 2, 2, 2)) * (0.6 + 0.4 * Math.sin(Math.PI * 2 * v) ** 2)
          break
        }
        case 'wormhole': {
          // a spiral tunnel sucking everything into its centre
          const dx = ((u + 0.5) % 1) - 0.5, dy = ((v + 0.5) % 1) - 0.5
          const r = Math.hypot(dx, dy) + 1e-4
          const env = 1 - smooth(0.32, 0.5, r)
          const swirl = 0.5 + 0.5 * Math.sin(Math.atan2(dy, dx) * 6 + Math.log(r) * 14)
          val = env * swirl * (1 - Math.exp(-r * 25)) + (1 - env) * fbm(seed, u * 8, v * 8, 3, 8) * 0.5
          break
        }
        case 'fractal': {
          // a Julia set folded onto the tile: endless curling detail
          // a triangle wave maps the tile onto the set mirrored, so it tiles
          let zx = (1 - 4 * Math.abs(u - 0.5)) * 1.7, zy = (1 - 4 * Math.abs(v - 0.5)) * 1.0
          const cr = -0.8 + hash(seed, 1, 2) * 0.08, ci = 0.156 + hash(seed, 3, 4) * 0.04
          let k = 0
          for (; k < 60 && zx * zx + zy * zy < 64; k++) { const t = zx * zx - zy * zy + cr; zy = 2 * zx * zy + ci; zx = t }
          const nu = k >= 60 ? 60 : k + 1 - Math.log2(Math.log(Math.sqrt(zx * zx + zy * zy)))
          val = k >= 60 ? 1 : (nu / 60) ** 0.6 * (0.8 + 0.2 * Math.sin(nu * 2))
          break
        }
        case 'plasma': {
          // electric plasma: interfering waves, bright and dark
          const w = fbm(seed, u * 3, v * 3, 3, 3) * 6
          const a = Math.sin(Math.PI * 2 * u * 3 + w) + Math.sin(Math.PI * 2 * v * 2 + w) + Math.sin(Math.PI * 2 * (u + v) * 2 + w * 0.5)
          val = 0.5 + 0.5 * Math.sin(a * Math.PI)
          break
        }
        case 'galaxy': {
          // a spiral galaxy: two arms around a bright core, in a field of stars
          const dx = u - 0.5, dy = v - 0.5
          const r = Math.hypot(dx, dy) + 1e-4
          const dust = fbm(seed + 1, u * 8, v * 8, 3, 8)
          const arms = (0.5 + 0.5 * Math.cos(2 * Math.atan2(dy, dx) - Math.log(r) * 5 + dust * 1.5)) ** 3
          const disc = Math.exp(-r * 6) * (1 - smooth(0.38, 0.48, r))
          const c = cells(seed, u, v, 20)
          const star = Math.exp(-(c.f1 * c.f1) / 0.004) * hash(seed, c.id, 5) ** 2
          val = Math.min(1, disc * (0.25 + arms) * 1.6 + Math.exp(-r * 40) + star * 0.7)
          break
        }
        case 'lightning': {
          // forked lightning bolts with a glow
          let g = 0
          // each bolt's path depends only on the row: worked out once per row
          let row = memo.get(-1 - iy)
          if (!row) {
            row = []
            for (let k = 0; k < 4; k++) row.push([(k + 0.5) / 4 + (fbm(seed + k * 11, v * 8, k * 3, 3, 8) - 0.5) * 0.35, (fbm(seed + k * 13, v * 4, k, 2, 4) - 0.5) * 0.3 * smooth(0.3, 0.7, (v * 2 + k * 0.3) % 1)])
            memo.set(-1 - iy, row)
          }
          for (let k = 0; k < 4; k++) {
            const x = row[k][0]
            let d = Math.abs(u - x); d = Math.min(d, 1 - d)
            const fork = row[k][1]
            let d2 = Math.abs(u - x - fork); d2 = Math.min(d2, 1 - d2)
            g = Math.max(g, Math.exp(-d * 90) + Math.exp(-d * 14) * 0.3, Math.exp(-d2 * 140) * 0.7)
          }
          val = Math.min(1, g)
          break
        }
        case 'iridescent': {
          // a holographic film: fine diagonal rainbow bands that shimmer and bend
          const w = fbm(seed, u * 3, v * 3, 3, 3) * 5
          const bands = 0.5 + 0.5 * Math.sin(Math.PI * 2 * (u * 8 + v * 8) + w)
          const fine = 0.5 + 0.5 * Math.sin(Math.PI * 2 * (u * 24 - v * 24) + w * 2)
          val = bands * 0.7 + fine * bands * 0.3
          break
        }
        case 'soundwaves': {
          // rows of sound waves drawn as equaliser bars
          const K = 5, j = Math.floor(v * K), y = (v * K) % 1
          const amp = 0.08 + 0.9 * fbm(seed + j * 7, u * 16, j, 2, 16) ** 1.5
          const bar = (u * 96) % 1 < 0.55 ? 1 : 0
          val = 0.15 + 0.75 * bar * (1 - smooth(amp * 0.45, amp * 0.45 + 0.03, Math.abs(y - 0.5)))
          break
        }
        case 'topo': {
          // topographic map: thin contour lines on flat ground, every fifth one bold
          const h = (fbm(seed, u * 2, v * 2, 3, 2) * 0.8 + fbm(seed + 1, u * 4, v * 4, 2, 4) * 0.2) * 10
          const f = h % 1, d = Math.min(f, 1 - f)
          const bold = Math.round(h) % 5 === 0
          val = 0.85 - 0.7 * (1 - smooth(bold ? 0.04 : 0.015, bold ? 0.07 : 0.035, d)) + h * 0.01
          break
        }
        case 'moire': {
          // moiré: two fine line gratings at a slight angle beating against each other
          const a = 0.5 + 0.5 * Math.sin(Math.PI * 2 * u * 40)
          const b = 0.5 + 0.5 * Math.sin(Math.PI * 2 * (u * 40 + v * 3))
          const c2 = 0.5 + 0.5 * Math.sin(Math.PI * 2 * (v * 40 + u * 2))
          val = a * b * 0.7 + c2 * 0.3
          break
        }
        case 'kaleidoscope': {
          // a kaleidoscope: a noise pattern mirrored into six-fold stars
          const x = Math.abs(((u * 2) % 1) - 0.5), y = Math.abs(((v * 2) % 1) - 0.5)
          const r = Math.hypot(x, y), seg = Math.PI / 6
          let a = Math.atan2(y, x) % (2 * seg)
          a = Math.abs(a - seg)
          const px = r * Math.cos(a), py = r * Math.sin(a)
          val = fbm(seed, px * 9 + 3, py * 9 + 3, 4) ** 1.5 + (1 - smooth(0, 0.02, Math.abs(r - 0.35))) * 0.4
          break
        }
        case 'chrome': {
          // liquid chrome: melted metal with sharp, mirror-like reflections
          const h = fbm(seed, u * 3, v * 3, 3, 3)
          const s = 0.5 + 0.5 * Math.sin(h * Math.PI * 9 + fbm(seed + 1, u * 2, v * 2, 2, 2) * 4)
          val = s ** 4 * 0.85 + h * 0.15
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
