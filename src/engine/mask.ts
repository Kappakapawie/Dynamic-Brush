/** A single-channel image with values in [0, 1]. 1 = paint, 0 = no paint. */
export type Mask = { w: number; h: number; data: Float32Array }

export function makeMask(w: number, h: number): Mask {
  return { w, h, data: new Float32Array(w * h) }
}

/** Bilinear sample at continuous pixel coordinates; outside is 0. */
export function sample(m: Mask, x: number, y: number): number {
  const x0 = Math.floor(x)
  const y0 = Math.floor(y)
  const fx = x - x0
  const fy = y - y0
  const at = (ix: number, iy: number) =>
    ix < 0 || iy < 0 || ix >= m.w || iy >= m.h ? 0 : m.data[iy * m.w + ix]
  const a = at(x0, y0)
  const b = at(x0 + 1, y0)
  const c = at(x0, y0 + 1)
  const d = at(x0 + 1, y0 + 1)
  return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy
}

/** Bilinear sample that wraps around (for tileable textures). */
export function sampleWrap(m: Mask, x: number, y: number): number {
  const w = m.w
  const h = m.h
  const xm = ((x % w) + w) % w
  const ym = ((y % h) + h) % h
  const x0 = Math.floor(xm)
  const y0 = Math.floor(ym)
  const x1 = (x0 + 1) % w
  const y1 = (y0 + 1) % h
  const fx = xm - x0
  const fy = ym - y0
  const d = m.data
  return (
    (d[y0 * w + x0] * (1 - fx) + d[y0 * w + x1] * fx) * (1 - fy) +
    (d[y1 * w + x0] * (1 - fx) + d[y1 * w + x1] * fx) * fy
  )
}

/** 8-bit bytes, 255 = paint (the .abr sample convention). */
export function toBytes(m: Mask): Uint8Array {
  const out = new Uint8Array(m.w * m.h)
  for (let i = 0; i < out.length; i++) out[i] = Math.round(Math.min(1, Math.max(0, m.data[i])) * 255)
  return out
}
