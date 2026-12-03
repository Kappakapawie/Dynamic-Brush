/** A point on a stroke. Coordinates in canvas pixels; pressure and tilt in [0, 1]/[-1, 1]. */
export type PathPoint = { x: number; y: number; p: number; tx: number; ty: number; t: number }

export type Path = { points: PathPoint[]; hasTilt: boolean }

export const point = (x: number, y: number, p = 1, t = 0): PathPoint => ({ x, y, p, tx: 0, ty: 0, t })

/** The stock preview stroke: an S-curve across a w x h box with a pressure swell. */
export function defaultPath(w: number, h: number, steps = 64): Path {
  const pts: PathPoint[] = []
  for (let i = 0; i <= steps; i++) {
    const u = i / steps
    const x = w * (0.1 + 0.8 * u)
    const y = h * (0.5 - 0.26 * Math.sin(u * Math.PI * 2))
    const p = Math.sin(Math.PI * Math.min(1, Math.max(0, u * 1.05 - 0.02))) ** 0.7
    pts.push(point(x, y, Math.max(0.05, p), u))
  }
  return { points: pts, hasTilt: false }
}

/** Mouse strokes: pressure from speed (slow = heavy), with a soft start. */
export function simulatePressure(path: Path, vmax = 1.6): Path {
  const pts = path.points
  let p = 0.3
  const out = pts.map((pt, i) => {
    if (i > 0) {
      const prev = pts[i - 1]
      const dt = Math.max(1, (pt.t - prev.t) * 1000)
      const v = Math.hypot(pt.x - prev.x, pt.y - prev.y) / dt
      const target = Math.min(1, Math.max(0.15, 1 - v / vmax))
      p += (target - p) * 0.25
    }
    const ramp = Math.min(1, (i + 1) / 6)
    return { ...pt, p: p * ramp }
  })
  return { points: out, hasTilt: false }
}

/** Moving-average smoothing (Photoshop's Smoothing, roughly). */
export function smoothPath(path: Path, amount: number): Path {
  const win = Math.round(amount * 6)
  if (win < 1 || path.points.length < 3) return path
  const pts = path.points
  const out = pts.map((pt, i) => {
    let x = 0, y = 0, c = 0
    for (let k = Math.max(0, i - win); k <= Math.min(pts.length - 1, i + win); k++) {
      x += pts[k].x; y += pts[k].y; c++
    }
    return { ...pt, x: x / c, y: y / c }
  })
  return { points: out, hasTilt: path.hasTilt }
}

/** Arc-length walker over a path. */
export function walker(path: Path) {
  const pts = path.points
  const cum = [0]
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y))
  const total = cum[cum.length - 1]
  let seg = 1
  return {
    total,
    /** Point at arc length s (call with increasing s). */
    at(sArc: number): PathPoint & { dir: number } {
      if (pts.length === 1) return { ...pts[0], dir: 0 }
      while (seg < pts.length - 1 && cum[seg] < sArc) seg++
      const a = pts[seg - 1]
      const b = pts[seg]
      const len = cum[seg] - cum[seg - 1] || 1
      const f = Math.min(1, Math.max(0, (sArc - cum[seg - 1]) / len))
      const lerp = (u: number, v: number) => u + (v - u) * f
      return {
        x: lerp(a.x, b.x), y: lerp(a.y, b.y), p: lerp(a.p, b.p), tx: lerp(a.tx, b.tx), ty: lerp(a.ty, b.ty), t: lerp(a.t, b.t),
        dir: Math.atan2(b.y - a.y, b.x - a.x),
      }
    },
  }
}
