import { type Brush, n, on, type StepId } from '../engine/brush'
import { defaultPath, type Path, point } from '../engine/path'
import { copyCanvas, fillRect, makeCanvas, type Canvas, type RGB, StrokeBuffer } from '../engine/raster'
import { type Dab, planDual, planStroke } from '../engine/stroke'

export type SceneOptions = {
  w: number
  h: number
  fg: RGB
  bg: RGB
  paper: RGB
  /** Single colour on plain paper (no test strip, no second stroke). */
  plain: boolean
  step: StepId
  /** The user's scribble, coordinates normalised to 0..1. Replaces the stock strokes. */
  scribble: Path[]
  /** Pixels per brush pixel. Default: fit the card (previewScale). The big canvas paints at real size. */
  scale?: number
  /** Low-resolution tips and grain, for quick comparisons. */
  draft?: boolean
}

export type PlannedStroke = { dabs: Dab[]; dual: Dab[]; fg: RGB; bg: RGB }

const mixRGB = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]

/** Preview scale so every brush paints at a comparable width on a card. */
export function previewScale(b: Brush, h: number): number {
  return (h * 0.22) / Math.max(1, n(b, 'size'))
}

function scaled(p: Path, w: number, h: number): Path {
  return { hasTilt: p.hasTilt, points: p.points.map((q) => ({ ...q, x: q.x * w, y: q.y * h })) }
}

/** Stock demo strokes for a step, in pixels; `role` says which colour paints them. */
export function stockStrokes(step: StepId, w: number, h: number, plain: boolean): { path: Path; role: 'fg' | 'bg' }[] {
  if (step === 'motion') {
    // pressure swells and a zigzag, so pressure, fade and direction controls show
    const pts = []
    for (let i = 0; i <= 90; i++) {
      const u = i / 90
      const x = w * (0.08 + 0.84 * u)
      const zig = u > 0.55 ? Math.sin((u - 0.55) * Math.PI * 9) * 0.16 : 0
      const y = h * (0.5 + zig - 0.18 * Math.sin(u * Math.PI * 1.2))
      const p = 0.1 + 0.9 * Math.sin(u * Math.PI * 2.2) ** 2
      // the pen tilts over and back, so tilt controls show too
      pts.push({ ...point(x, y, p, u), tx: Math.sin(u * Math.PI) * 0.9 })
    }
    return [{ path: { points: pts, hasTilt: true }, role: 'fg' }]
  }
  const main = { path: defaultPath(w, h), role: 'fg' as const }
  if (plain) return [main]
  if (step === 'flow') {
    const shifted = (dy: number, role: 'fg' | 'bg') => ({
      path: { ...main.path, points: main.path.points.map((q) => ({ ...q, y: q.y + dy * h })) },
      role,
    })
    return [shifted(-0.14, 'fg'), main, shifted(0.14, 'bg')]
  }
  const cross: Path = {
    hasTilt: false,
    points: Array.from({ length: 33 }, (_, i) => {
      const u = i / 32
      return point(w * (0.3 + 0.45 * u), h * (0.12 + 0.76 * u), Math.sin(Math.PI * u) ** 0.6 + 0.05, u)
    }),
  }
  return [main, { path: cross, role: 'bg' }]
}

/** Paper plus the colour test strip (existing paint the strokes cross). */
export function sceneBase(o: SceneOptions): Canvas {
  const c = makeCanvas(o.w, o.h, o.paper)
  if (!o.plain) {
    fillRect(c, o.w * 0.3, 0, o.w * 0.44, o.h, o.bg, 1)
    fillRect(c, o.w * 0.56, 0, o.w * 0.7, o.h, mixRGB(o.paper, o.fg, 0.35), 1)
  }
  return c
}

export function planScene(b: Brush, seed: number, o: SceneOptions): PlannedStroke[] {
  const scale = o.scale ?? previewScale(b, o.h)
  const strokes = o.scribble.length
    ? o.scribble.map((p) => ({ path: scaled(p, o.w, o.h), role: 'fg' as const }))
    : stockStrokes(o.step, o.w, o.h, o.plain)
  return strokes.map((st, k) => {
    const fg = st.role === 'fg' ? o.fg : o.bg
    const bg = st.role === 'fg' ? o.bg : o.fg
    return {
      dabs: planStroke(b, st.path, seed + k * 101, scale),
      dual: on(b, 'dualOn') ? planDual(b, st.path, seed + k * 101, scale) : [],
      fg: o.plain ? o.fg : fg,
      bg: o.plain ? o.bg : bg,
    }
  })
}

/** Render a full card. */
export function renderScene(b: Brush, seed: number, o: SceneOptions): Canvas {
  const c = sceneBase(o)
  const scale = o.scale ?? previewScale(b, o.h)
  for (const st of planScene(b, seed, o)) {
    const sb = new StrokeBuffer(c.w, c.h, b, { fg: st.fg, bg: st.bg, scale, draft: o.draft, under: c, paper: o.paper })
    sb.addDual(st.dual)
    sb.add(st.dabs)
    sb.compositeOnto(c)
  }
  return c
}

/**
 * Frame-by-frame demo: returns a function that renders the scene with a fraction `t` (0..1)
 * of all dabs laid down, strokes one after another.
 */
export function demoPlayer(b: Brush, seed: number, o: SceneOptions) {
  const scale = o.scale ?? previewScale(b, o.h)
  const strokes = planScene(b, seed, o)
  const total = strokes.reduce((a, st) => a + st.dabs.length, 0)
  const base = sceneBase(o)
  let done = copyCanvas(base) // canvas with finished strokes
  let idx = 0 // stroke in progress
  let buf: StrokeBuffer | null = null
  let before = 0 // dabs in finished strokes
  return {
    total,
    frame(t: number): Canvas {
      const want = Math.round(Math.min(1, Math.max(0, t)) * total)
      if (want < before + (buf?.stamped ?? 0)) {
        // restart
        done = copyCanvas(base); idx = 0; buf = null; before = 0
      }
      let out = copyCanvas(done)
      while (idx < strokes.length) {
        const st = strokes[idx]
        if (!buf) { buf = new StrokeBuffer(o.w, o.h, b, { fg: st.fg, bg: st.bg, scale, under: done, paper: o.paper }); buf.addDual(st.dual) }
        const target = Math.min(st.dabs.length, want - before)
        if (target > buf.stamped) buf.add(st.dabs.slice(buf.stamped, target))
        out = copyCanvas(done)
        buf.compositeOnto(out)
        if (buf.stamped >= st.dabs.length) {
          done = out
          before += st.dabs.length
          idx++
          buf = null
          out = copyCanvas(done)
          continue
        }
        break
      }
      return out
    },
  }
}
