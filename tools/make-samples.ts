/**
 * Writes test files for checking export in Photoshop:
 * - dynamic-brush-test.abr: one brush per material, plus each tip as PNG (the manual fallback).
 * - dynamic-brush-modes.abr: one brush per texture mode, per break-up (dual brush) mode, per
 *   control (fade, tilt, direction, initial direction) and one with colour dynamics, with
 *   modes-preview.png showing how our preview paints them (same order, left to right, top down).
 * Run: npm run samples
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { deflateSync } from 'node:zlib'
import { writeAbr } from '../src/engine/abr'
import { type Brush, DUAL_MODES, TEXTURE_MODES } from '../src/engine/brush'
import { MATERIALS, materialBrush } from '../src/engine/material'
import { abrEntry } from '../src/engine/export'
import { renderScene } from '../src/ui/scene'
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

/** PNG from greyscale paint (black paint on white, how Photoshop wants a brush source) or RGB. */
function png(w: number, h: number, paint: Uint8Array, channels: 1 | 3 = 1): Uint8Array {
  const stride = w * channels + 1
  const raw = new Uint8Array(stride * h)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w * channels; x++) raw[y * stride + 1 + x] = channels === 1 ? 255 - paint[y * w + x] : paint[y * w * 3 + x]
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
  dv.setUint32(0, w); dv.setUint32(4, h); ihdr[8] = 8; ihdr[9] = channels === 1 ? 0 : 2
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

// --- modes file -------------------------------------------------------------------------
const base: Brush = { ...materialBrush('ink'), size: 60, spacing: 0.08, sizeControl: 'off' }
const modes: { name: string; brush: Brush }[] = [
  ...TEXTURE_MODES.map((m) => ({
    name: `DB Texture ${m}`,
    brush: { ...base, grainOn: true, grainType: 'concrete', grainMode: m, grainDepth: 0.85, grainMinDepth: 0, grainScale: 1 },
  })),
  ...DUAL_MODES.map((m) => ({
    name: `DB Dual ${m}`,
    brush: { ...base, dualOn: true, dualForm: 'grainy', dualMode: m, dualSize: 0.5, dualSpacing: 0.25, dualScatter: 0.6, dualCount: 2 },
  })),
  { name: 'DB Size fade', brush: { ...base, sizeControl: 'fade', fadeSteps: 60, minDiameter: 0 } },
  { name: 'DB Size tilt', brush: { ...base, sizeControl: 'tilt', minDiameter: 0 } },
  { name: 'DB Angle direction', brush: { ...base, roundness: 0.2, angleControl: 'direction' } },
  { name: 'DB Angle initial direction', brush: { ...base, roundness: 0.2, angleControl: 'initialDirection' } },
  { name: 'DB Colour jitter', brush: { ...base, colorOn: true, colorPerTip: true, hueJitter: 0.1, satJitter: 0.3, briJitter: 0.2, fgbgJitter: 0.5 } },
]
writeFileSync(`${dir}/dynamic-brush-modes.abr`, writeAbr(modes.map((m) => abrEntry(m.name, m.brush))))

// preview sheet: 4 columns of cards
const CW = 300, CH = 150, COLS = 4
const rows = Math.ceil(modes.length / COLS)
const sheet = new Uint8Array(CW * COLS * CH * rows * 3).fill(255)
modes.forEach((m, i) => {
  const c = renderScene(m.brush, 7, { w: CW, h: CH, fg: [0.08, 0.08, 0.08], bg: [0.8, 0.25, 0.15], paper: [1, 1, 1], plain: true, step: 'flow', scribble: [] })
  const ox = (i % COLS) * CW, oy = Math.floor(i / COLS) * CH
  for (let y = 0; y < CH; y++)
    for (let x = 0; x < CW; x++)
      for (let k = 0; k < 3; k++) sheet[((oy + y) * CW * COLS + ox + x) * 3 + k] = Math.round(Math.min(1, Math.max(0, c.rgb[(y * CW + x) * 3 + k])) * 255)
})
writeFileSync(`${dir}/modes-preview.png`, png(CW * COLS, CH * rows, sheet, 3))
console.log(`wrote ${modes.length} mode brushes to ${dir}/`)
