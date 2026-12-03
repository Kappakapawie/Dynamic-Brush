/**
 * Writes test files for checking export in Photoshop: one .abr with a brush per material
 * plus each tip as PNG (the manual fallback: open PNG, Edit > Define Brush Preset).
 * Run: npm run samples
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { deflateSync } from 'node:zlib'
import { writeAbr } from '../src/engine/abr'
import { MATERIALS, materialBrush } from '../src/engine/brush'
import { toBytes } from '../src/engine/mask'
import { croppedTip, tipRecipe } from '../src/engine/tip'

function crc32(buf: Uint8Array): number {
  let c = ~0
  for (const b of buf) {
    c ^= b
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1))
  }
  return ~c >>> 0
}

/** Greyscale PNG, black paint on white (how Photoshop wants a brush source image). */
function png(w: number, h: number, paint: Uint8Array): Uint8Array {
  const raw = new Uint8Array((w + 1) * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw[y * (w + 1) + 1 + x] = 255 - paint[y * w + x]
  const chunk = (type: string, data: Uint8Array) => {
    const out = new Uint8Array(12 + data.length)
    const dv = new DataView(out.buffer)
    dv.setUint32(0, data.length)
    for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i)
    out.set(data, 8)
    dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)))
    return out
  }
  const ihdr = new Uint8Array(13)
  const dv = new DataView(ihdr.buffer)
  dv.setUint32(0, w); dv.setUint32(4, h); ihdr[8] = 8; ihdr[9] = 0
  const parts = [Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', new Uint8Array())]
  const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0))
  let o = 0
  for (const p of parts) { out.set(p, o); o += p.length }
  return out
}

const dir = process.argv[2] ?? 'samples'
mkdirSync(dir, { recursive: true })
const entries = MATERIALS.map((m) => {
  const brush = materialBrush(m.id)
  const t = croppedTip(tipRecipe(brush))
  const bytes = toBytes(t)
  writeFileSync(`${dir}/tip-${m.id}.png`, png(t.w, t.h, bytes))
  return { name: `Dynamic Brush ${m.name}`, brush, tip: { w: t.w, h: t.h, bytes } }
})
writeFileSync(`${dir}/dynamic-brush-test.abr`, writeAbr(entries))
console.log(`wrote ${entries.length} brushes to ${dir}/`)
