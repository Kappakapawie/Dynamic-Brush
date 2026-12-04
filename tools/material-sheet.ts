// Test sheet for spec 004: per material, round 1 and a later round (is every card still the
// tool?), Become… examples and all 40 textures, written as one HTML page for judging by eye.
// Run: npx tsx tools/material-sheet.ts out.html
import { writeFileSync } from 'node:fs'
import { deflateSync } from 'node:zlib'
import { type Brush, describe, GRAIN_NAMES, GRAIN_TYPES } from '../src/engine/brush'
import { exploreRound } from '../src/engine/evolve'
import { become, MATERIALS, materialBrush } from '../src/engine/material'
import type { Canvas, RGB } from '../src/engine/raster'
import { renderScene, type SceneOptions } from '../src/ui/scene'

const hex = (h: string): RGB => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as RGB
const fg = hex('#1f1d24'), bg = hex('#c4553f'), paper = hex('#f6f1e7')
const W = 200, H = 124
const opts = (w: number, h: number, extra: Partial<SceneOptions> = {}): SceneOptions => ({ w, h, fg, bg, paper, plain: false, step: 'tip', scribble: [], ...extra })
const look = (b: Brush) => renderScene(b, 5, opts(60, 36, { plain: true, draft: true })).rgb

const crc = (b: Uint8Array) => { let c = ~0; for (const v of b) { c ^= v; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)) } return ~c >>> 0 }
function png(c: Canvas): string {
  const raw = new Uint8Array((c.w * 3 + 1) * c.h)
  for (let y = 0; y < c.h; y++) for (let x = 0; x < c.w * 3; x++) raw[y * (c.w * 3 + 1) + 1 + x] = Math.round(Math.min(1, Math.max(0, c.rgb[y * c.w * 3 + x])) * 255)
  const chunk = (t: string, d: Uint8Array) => { const o = new Uint8Array(12 + d.length); const dv = new DataView(o.buffer); dv.setUint32(0, d.length); for (let i = 0; i < 4; i++) o[4 + i] = t.charCodeAt(i); o.set(d, 8); dv.setUint32(8 + d.length, crc(o.subarray(4, 8 + d.length))); return o }
  const ih = new Uint8Array(13); const dv = new DataView(ih.buffer); dv.setUint32(0, c.w); dv.setUint32(4, c.h); ih[8] = 8; ih[9] = 2
  return 'data:image/png;base64,' + Buffer.concat([Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', new Uint8Array())]).toString('base64')
}
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
type Card = { b: Brush; tag: string }
const card = (c: Card) => `<figure><img src="${png(renderScene(c.b, 3, opts(W, H)))}" alt=""><figcaption><b>${esc(c.tag)}</b><span>${esc(describe(c.b))}</span></figcaption></figure>`
const sections: string[] = []
const row = (title: string, cards: Card[]) => sections.push(`<section><h3>${esc(title)}</h3><div class="row">${cards.map(card).join('')}</div></section>`)
const head = (t: string, p: string) => sections.push(`<h2>${esc(t)}</h2><p class="lead">${esc(p)}</p>`)
const round = (parent: Brush, depth: number, seed: number): Card[] => {
  const { brushes, tags } = exploreRound([parent], [], seed, { look, depth })
  return brushes.map((b, i) => ({ b, tag: i === 0 ? 'Your brush' : tags[i] ?? '' }))
}

for (const m of MATERIALS) {
  head(m.name, `${m.hint}. Left columns realistic, right columns fantasy. Is every card still ${m.name.toLowerCase()}?`)
  let cur = materialBrush(m.id)
  const r1 = round(cur, 0, 11 + m.id.length)
  row('Round 1', r1)
  cur = r1[4].b
  for (let d = 1; d < 5; d++) cur = round(cur, d, 40 + d)[1 + (d % 8)].b
  row('Round 6 (after picking a few)', round(cur, 5, 77))
}

head('Become…', 'One textured ink brush becomes each other tool: the texture and colour stay, the tool changes.')
const tex = { ...materialBrush('ink'), grainOn: true, grainType: 'marble', grainDepth: 0.55, grainMode: 'multiply', colorOn: true, fgbgJitter: 0.35 }
row('Ink with marble → every tool', [{ b: tex, tag: 'Ink (start)' }, ...MATERIALS.filter((m) => m.id !== 'ink').map((m) => ({ b: become(tex, m.id), tag: `Became ${m.name}` }))])

head('All 40 textures', 'The Texture material with each texture.')
for (let i = 0; i < GRAIN_TYPES.length; i += 10)
  row(`Textures ${i + 1}-${Math.min(GRAIN_TYPES.length, i + 10)}`, GRAIN_TYPES.slice(i, i + 10).map((t) => ({ b: { ...materialBrush('texture'), grainType: t }, tag: GRAIN_NAMES[t] ?? t })))

const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Material Test Sheet</title>
<style>
:root{--bg:#f4f1ec;--fg:#1f1d24;--mute:#6b6772;--card:#fff;--accent:#a8671a}@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){--bg:#16151a;--fg:#ece8e1;--mute:#9a96a0;--card:#222128;--accent:#f2c879}}:root[data-theme="dark"]{--bg:#16151a;--fg:#ece8e1;--mute:#9a96a0;--card:#222128;--accent:#f2c879}
body{margin:0;padding:24px 16px 64px;background:var(--bg);color:var(--fg);font:14px/1.45 system-ui,sans-serif}
h1{font-size:22px;margin:0 0 6px}h2{font-size:17px;margin:36px 0 4px;color:var(--accent)}h3{font-size:12px;margin:12px 0 4px;text-transform:uppercase;letter-spacing:.06em;color:var(--mute)}
p{margin:0 0 8px;color:var(--mute)}p.lead{color:var(--fg);max-width:70ch}
.row{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:8px}
figure{margin:0;background:var(--card);border-radius:8px;overflow:hidden}
img{display:block;width:100%;height:auto}
figcaption{padding:5px 7px;display:flex;flex-direction:column;gap:1px}figcaption b{font-size:11px}figcaption span{font-size:10px;color:var(--mute)}
</style></head><body><h1>Material test sheet</h1><p class="lead">Spec 004. Every material should stay its tool on every card while texture, colour and spread change. Card 1 of each row is the brush the round grew from.</p>${sections.join('')}</body></html>`
writeFileSync(process.argv[2] ?? 'material-sheet.html', html)
console.log('wrote', (html.length / 1e6).toFixed(1), 'MB')
