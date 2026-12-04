// Throwaway prototype for spec 003: rows of nine cards, the current Explore round next to
// the proposed one (per-card keeps with partners, wild first rounds, liveliness, ♥ heart),
// written as one HTML page for judging by eye. Nothing here is used by the app.
import { writeFileSync } from 'node:fs'
import { deflateSync } from 'node:zlib'
import { type Brush, describe, GENE_BY_ID, genesOf, type StepId } from '../src/engine/brush'
import { materialBrush } from '../src/engine/material'
import { ALL_STEPS, ASPECTS, breed, exploreRound } from '../src/engine/evolve'
import { type Canvas, makeCanvas, type RGB, StrokeBuffer } from '../src/engine/raster'
import { rng } from '../src/engine/random'
import { planScene, renderScene, type SceneOptions } from '../src/ui/scene'

const hex = (h: string): RGB => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as RGB
const fg = hex('#1f1d24'), bg = hex('#c4553f'), paper = hex('#f6f1e7')
const W = 240, H = 150

// ---- the colourful underpainting (proposal 5) ----
function underpainting(w: number, h: number): Canvas {
  const c = makeCanvas(w, h, paper)
  const blobs: [number, number, number, RGB][] = [
    [0.22, 0.3, 0.28, hex('#e9b44c')], [0.55, 0.7, 0.3, hex('#4f8a8b')], [0.82, 0.28, 0.24, hex('#d9867a')], [0.4, 0.95, 0.2, hex('#7a6fa8')],
  ]
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 3
      for (const [bx, by, br, col] of blobs) {
        const d = Math.hypot(x / w - bx, (y / h - by) * (h / w)) / br
        const a = 0.85 * Math.max(0, 1 - d * d) ** 1.5
        for (let k = 0; k < 3; k++) c.rgb[i + k] = c.rgb[i + k] * (1 - a) + col[k] * a
      }
    }
  return c
}
const basePlain = (w: number, h: number) => underpainting(w, h)

function renderOver(b: Brush, seed: number, o: SceneOptions): Canvas {
  const c = basePlain(o.w, o.h)
  for (const st of planScene(b, seed, o)) {
    const sb = new StrokeBuffer(c.w, c.h, b, { fg: st.fg, bg: st.bg, scale: o.scale ?? (o.h * 0.22) / (b.size as number), draft: o.draft })
    sb.addDual(st.dual); sb.add(st.dabs); sb.compositeOnto(c)
  }
  return c
}

const opts = (w: number, h: number, extra: Partial<SceneOptions> = {}): SceneOptions => ({ w, h, fg, bg, paper, plain: false, step: 'tip', scribble: [], ...extra })
const lookPlain = (b: Brush) => renderScene(b, 5, opts(60, 36, { plain: true, draft: true })).rgb
const LOOK_BASE = basePlain(60, 36).rgb
const lookOver = (b: Brush) => renderOver(b, 5, opts(60, 36, { draft: true })).rgb

// ---- liveliness (proposal 4): colour variety + partial mixing over the underpainting ----
function liveliness(look: ArrayLike<number>): number {
  let n = 0, mix = 0, s = [0, 0, 0], s2 = [0, 0, 0]
  for (let i = 0; i < look.length; i += 3) {
    const d = Math.abs(look[i] - LOOK_BASE[i]) + Math.abs(look[i + 1] - LOOK_BASE[i + 1]) + Math.abs(look[i + 2] - LOOK_BASE[i + 2])
    if (d < 0.06) continue
    n++
    const toFg = Math.abs(look[i] - fg[0]) + Math.abs(look[i + 1] - fg[1]) + Math.abs(look[i + 2] - fg[2])
    if (toFg > 0.25) mix++
    for (let k = 0; k < 3; k++) { s[k] += look[i + k]; s2[k] += look[i + k] ** 2 }
  }
  if (n < 20) return 0
  const sd = [0, 1, 2].reduce((a, k) => a + Math.sqrt(Math.max(0, s2[k] / n - (s[k] / n) ** 2)), 0) / 3
  return sd * 2 + (mix / n) * 0.6 + Math.min(1, n / (look.length / 3) / 0.25) * 0.3
}
const pix = (a: ArrayLike<number>, b: ArrayLike<number>) => { let d = 0; for (let i = 0; i < a.length; i++) d += Math.abs(a[i] - b[i]); return d / a.length }

// ---- proposed round ----
type Aspect = 'shape' | 'texture' | 'motion' | 'colour' | 'flow'
const LABEL: Record<Aspect, string> = { shape: 'shape', texture: 'texture', motion: 'motion', colour: 'colour', flow: 'flow' }
const STEPS: Record<Aspect, StepId[]> = Object.fromEntries(ASPECTS.map((a) => [a.id, a.steps])) as Record<Aspect, StepId[]>
/** Card keeps X -> mostly changes these (genes; a step name means all of its genes). */
const PARTNERS: Record<Aspect, { vary: (StepId | string)[]; says: string }> = {
  colour: { vary: ['flow', 'grainMode', 'grainDepth', 'dualMode'], says: 'new mixing' },
  shape: { vary: ['grain', 'breakup', 'stroke', 'motion'], says: 'new texture + motion' },
  texture: { vary: ['tip', 'grainMode', 'grainDepth', 'grainScale'], says: 'new shape + texture mode' },
  motion: { vary: ['colour', 'scatter', 'count', 'scatterControl', 'fgbgControl'], says: 'new colour + scatter' },
  flow: { vary: ['colour', 'tip'], says: 'new colour + shape' },
}
const genesFor = (list: (StepId | string)[]) => list.flatMap((x) => (ALL_STEPS.includes(x as StepId) ? genesOf(x as StepId).map((g) => g.id) : [x]))
const ALL_GENES = ALL_STEPS.flatMap((s) => genesOf(s).map((g) => g.id))

/** What a card changes, in words, from the genes it actually varies. */
function says(vary: string[]): string {
  const words: string[] = []
  for (const a of ['shape', 'texture', 'motion', 'colour', 'flow'] as Aspect[]) {
    const own = vary.filter((g) => STEPS[a].includes(GENE_BY_ID[g].step))
    if (!own.length) continue
    const all = STEPS[a].flatMap((st) => genesOf(st)).length
    if (a === 'flow') words.push('mixing')
    else if (a === 'texture' && own.length <= 4 && own.some((g) => g.startsWith('grain'))) words.push('texture mode')
    else if (a === 'motion' && own.length < all / 2) words.push('scatter')
    else words.push(LABEL[a])
  }
  return 'new ' + words.join(' + ')
}

type Card = { b: Brush; tag: string; live?: number }

function pickCard(parent: Brush, vary: string[], strength: number, shown: ArrayLike<number>[], seed: number, extra?: (c: Brush, r: ReturnType<typeof rng>) => void): { b: Brush; look: ArrayLike<number>; live: number } {
  const locks = new Set(ALL_GENES.filter((g) => !vary.includes(g)))
  const steps = [...new Set(vary.map((g) => GENE_BY_ID[g].step))]
  const r = rng(seed)
  let best: { b: Brush; look: ArrayLike<number>; live: number } | null = null, bestS = -1
  for (let t = 0; t < 5; t++) {
    const c = breed([parent], { step: steps, locks, plan: [{ steps, strength }], count: 2 }, seed + t * 31)[1]
    extra?.(c, r)
    const look = lookOver(c)
    const live = liveliness(look)
    const d = Math.min(...shown.map((s) => pix(s, look)))
    const sc = d * 4 + live
    if (sc > bestS) { bestS = sc; best = { b: c, look, live } }
  }
  return best!
}

/** Wild first rounds: everything new, colour and mixing switched on/off at random. */
function wildExtra(c: Brush, r: ReturnType<typeof rng>) {
  if (r.next() < 0.5) { c.colorOn = true; c.hueJitter = r.next() * 0.12; c.briJitter = r.next() * 0.4; c.fgbgJitter = r.next() * 0.6 }
  if (r.next() < 0.4) c.wetEdges = true
  if (r.next() < 0.5) c.opacity = 0.35 + r.next() * 0.5
  if (r.next() < 0.4) c.blendMode = r.pick(['multiply', 'darken', 'linearBurn', 'colorBurn'])
}

function proposedRound(parent: Brush, depth: number, kept: Aspect[], seed: number, heart?: Aspect[]): Card[] {
  const r = rng(seed)
  const out: Card[] = [{ b: parent, tag: 'Your brush' }]
  const shown = [lookOver(parent)]
  const add = (c: { b: Brush; look: ArrayLike<number>; live: number }, tag: string) => { out.push({ b: c.b, tag, live: c.live }); shown.push(c.look) }
  const keep = [...kept, ...(heart ?? [])]
  const free = (['shape', 'texture', 'motion', 'colour', 'flow'] as Aspect[]).filter((a) => !keep.includes(a))
  const freeGenes = free.flatMap((a) => STEPS[a]).flatMap((s) => genesOf(s).map((g) => g.id))
  if (depth < 3 && !heart) {
    // first rounds: very wild
    for (let k = 1; k < 9; k++) add(pickCard(parent, freeGenes, 1, shown, seed + k * 977, wildExtra), 'All new')
    return out
  }
  // close card (with a heart: the special parts may move a little too)
  add(pickCard(parent, heart ? ALL_GENES.filter((g) => !kept.some((a) => STEPS[a].includes(GENE_BY_ID[g].step))) : freeGenes, 0.25, shown, seed + 11), heart ? 'Closer to ♥' : 'A little different')
  // per-card experiments: keep one part (plus the user's keeps and the heart), change its partners
  const anchors = (['colour', 'shape', 'texture', 'motion', 'flow'] as Aspect[])
  const order = anchors.sort(() => r.next() - 0.5)
  for (const a of order) {
    if (out.length >= 7) break
    const vary = genesFor(PARTNERS[a].vary).filter((g) => !keep.some((k) => STEPS[k].includes(GENE_BY_ID[g].step)) || (heart && !kept.includes(a) && false))
    if (vary.length === 0) continue
    const extra = a === 'colour' ? (c: Brush) => { c.colorOn = parent.colorOn } : undefined
    add(pickCard(parent, vary, 1, shown, seed + out.length * 1543, extra), `Your ${LABEL[a]} · ${says(vary)}`)
  }
  while (out.length < 9) add(pickCard(parent, freeGenes, 1, shown, seed + out.length * 2111, wildExtra), heart ? 'New around ♥' : 'All new')
  return out
}

// ---- ♥ heart (proposal 6): ablation, aspect by aspect ----
function special(card: Brush, parent: Brush): { aspect: Aspect; score: number }[] {
  const base = lookOver(card)
  const res = (['shape', 'texture', 'motion', 'colour', 'flow'] as Aspect[]).map((a) => {
    const c = { ...card }
    for (const s of STEPS[a]) for (const g of genesOf(s)) c[g.id] = parent[g.id]
    return { aspect: a, score: pix(base, lookOver(c)) }
  })
  return res.sort((x, y) => y.score - x.score)
}

// ---- current round, for comparison ----
function currentRound(parent: Brush, kept: Aspect[], seed: number): Card[] {
  const { brushes, tags } = exploreRound([parent], kept, seed, { look: lookPlain, depth: 5 })
  return brushes.map((b, i) => ({ b, tag: i === 0 ? 'Your brush' : tags[i]! }))
}

// ---- PNG + HTML ----
const crc = (b: Uint8Array) => { let c = ~0; for (const v of b) { c ^= v; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)) } return ~c >>> 0 }
function png(c: Canvas): string {
  const raw = new Uint8Array((c.w * 3 + 1) * c.h)
  for (let y = 0; y < c.h; y++) for (let x = 0; x < c.w * 3; x++) raw[y * (c.w * 3 + 1) + 1 + x] = Math.round(Math.min(1, Math.max(0, c.rgb[y * c.w * 3 + x])) * 255)
  const chunk = (t: string, d: Uint8Array) => { const o = new Uint8Array(12 + d.length); const dv = new DataView(o.buffer); dv.setUint32(0, d.length); for (let i = 0; i < 4; i++) o[4 + i] = t.charCodeAt(i); o.set(d, 8); dv.setUint32(8 + d.length, crc(o.subarray(4, 8 + d.length))); return o }
  const ih = new Uint8Array(13); const dv = new DataView(ih.buffer); dv.setUint32(0, c.w); dv.setUint32(4, c.h); ih[8] = 8; ih[9] = 2
  return 'data:image/png;base64,' + Buffer.concat([Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', new Uint8Array())]).toString('base64')
}
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
const cardHtml = (c: Card, over: boolean) =>
  `<figure><img src="${png(over ? renderOver(c.b, 3, opts(W, H)) : renderScene(c.b, 3, opts(W, H)))}" alt=""><figcaption><b>${esc(c.tag)}</b><span>${esc(describe(c.b))}</span></figcaption></figure>`

const sections: string[] = []
const row = (title: string, note: string, cards: Card[], over: boolean) => sections.push(`<section><h3>${esc(title)}</h3><p>${esc(note)}</p><div class="row">${cards.map((c) => cardHtml(c, over)).join('')}</div></section>`)
const head = (t: string, p: string) => sections.push(`<h2>${esc(t)}</h2><p class="lead">${esc(p)}</p>`)

const start = materialBrush('watercolour')
head('1 · The first round from a material', 'Today: one close card, focused cards, wild cards. Proposed: everything wild, with colour and mixing switched on and off, over a colourful underpainting.')
row('Today', 'Watercolour, round 1', currentRound(start, [], 101), false)
const first = proposedRound(start, 0, [], 101)
row('Proposed', 'Watercolour, round 1', first, true)

// a lively parent for the later rows: the liveliest card of the proposed first round
const parent = first.slice(1).sort((a, b) => (b.live ?? 0) - (a.live ?? 0))[0].b
head('2 · Later rounds, nothing kept', 'Proposed: each card keeps one part of your brush and changes the parts that bring it to life; the tag says which.')
row('Today', 'Round 5', currentRound(parent, [], 202), false)
row('Proposed', 'Round 5', proposedRound(parent, 5, [], 202), true)

for (const k of ['colour', 'shape', 'texture', 'motion'] as Aspect[]) {
  head(`3 · You keep ${LABEL[k]}`, `Your ${LABEL[k]} is kept on every card.`)
  row('Today', `Keep ${LABEL[k]}`, currentRound(parent, [k], 300 + k.length), false)
  row('Proposed', `Keep ${LABEL[k]}`, proposedRound(parent, 5, [k], 300 + k.length), true)
}

// heart: take a lively card from the proposed round 5, find what's special, explore around it
const r5 = proposedRound(parent, 5, [], 404)
const loved = r5.slice(1).sort((a, b) => (b.live ?? 0) - (a.live ?? 0))[0]
const sp = special(loved.b, parent)
const top = sp.filter((s) => s.score >= sp[0].score * 0.5).map((s) => s.aspect)
head('4 · ♥ Heart', `You heart "${loved.tag}". Setting each part back to your previous brush, one at a time, changes the look this much: ${sp.map((s) => `${LABEL[s.aspect]} ${(s.score * 100).toFixed(1)}`).join(', ')}. Seems special: ${top.map((a) => LABEL[a]).join(' + ')}. The next round keeps that and explores the rest.`)
row('The ♥ card', '', [{ b: loved.b, tag: '♥ ' + loved.tag }], true)
row('Next round with ♥', `Kept as special: ${top.join(', ')}`, proposedRound(loved.b, 6, [], 505, top), true)

const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Explore Test Sheet</title>
<style>
:root{--bg:#f4f1ec;--fg:#1f1d24;--mute:#6b6772;--card:#fff;--accent:#a8671a}@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){--bg:#16151a;--fg:#ece8e1;--mute:#9a96a0;--card:#222128;--accent:#f2c879}}:root[data-theme="dark"]{--bg:#16151a;--fg:#ece8e1;--mute:#9a96a0;--card:#222128;--accent:#f2c879}
body{margin:0;padding:24px 16px 64px;background:var(--bg);color:var(--fg);font:14px/1.45 system-ui,sans-serif}
h1{font-size:22px;margin:0 0 6px}h2{font-size:17px;margin:36px 0 4px;color:var(--accent)}h3{font-size:13px;margin:12px 0 2px;text-transform:uppercase;letter-spacing:.06em;color:var(--mute)}
p{margin:0 0 8px;color:var(--mute)}p.lead{color:var(--fg);max-width:70ch}
.row{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:10px}
figure{margin:0;background:var(--card);border-radius:8px;overflow:hidden}
img{display:block;width:100%;height:auto}
figcaption{padding:6px 8px;display:flex;flex-direction:column;gap:2px}figcaption b{font-size:12px}figcaption span{font-size:11px;color:var(--mute)}
</style></head><body><h1>Explore test sheet</h1><p class="lead">Spec 003 prototype. Each section: today's round, then the proposed one. Which rows have the "art by itself" quality? Card 1 is always your brush.</p>${sections.join('')}</body></html>`
writeFileSync(process.argv[2] ?? 'explore-sheet.html', html)
console.log('heart special:', sp.map((s) => `${s.aspect} ${s.score.toFixed(3)}`).join(', '))
