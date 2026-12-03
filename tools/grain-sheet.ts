// Writes samples/grains.png: every grain type as a 128 px tile, for checking how they look.
import { writeFileSync } from 'node:fs'
import { deflateSync } from 'node:zlib'
import { GRAIN_TYPES } from '../src/engine/brush'
import { makeGrain } from '../src/engine/grain'
const T = 128, COLS = 4, rows = Math.ceil(GRAIN_TYPES.length / COLS)
const W = T * COLS, H = T * rows
const raw = new Uint8Array((W + 1) * H)
GRAIN_TYPES.forEach((type, k) => {
  const m = makeGrain({ type, seed: 3 })
  const ox = (k % COLS) * T, oy = Math.floor(k / COLS) * T
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) raw[(oy + y) * (W + 1) + 1 + ox + x] = Math.round(m.data[y * T + x] * 255)
})
const crc = (b: Uint8Array) => { let c = ~0; for (const v of b) { c ^= v; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)) } return ~c >>> 0 }
const chunk = (t: string, d: Uint8Array) => { const o = new Uint8Array(12 + d.length); const dv = new DataView(o.buffer); dv.setUint32(0, d.length); for (let i = 0; i < 4; i++) o[4 + i] = t.charCodeAt(i); o.set(d, 8); dv.setUint32(8 + d.length, crc(o.subarray(4, 8 + d.length))); return o }
const ih = new Uint8Array(13); const dv = new DataView(ih.buffer); dv.setUint32(0, W); dv.setUint32(4, H); ih[8] = 8
const parts = [Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', deflateSync(raw)), chunk('IEND', new Uint8Array())]
writeFileSync(process.argv[2] ?? 'samples/grains.png', Buffer.concat(parts))
console.log(GRAIN_TYPES.join(', '))
