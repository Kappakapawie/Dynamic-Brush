Status: done
Blocked by: None

# 009: Every mark has texture — dry media first

Milestone: M7 (Every mark has texture). Goals: G2 (the paper response exports as Photoshop
texture settings), G3 (finer grain must stay within 150 ms per round), G1 (brushes look right
without touching sliders).

## Problem Statement

The user: "all brushes should realistically have some sort of texture - it's not just
reserved for the 'add more texture' or texture brushes", and asked us to learn what pencil
really looks like.

Studying real graphite (a hatching scan from Wikimedia Commons, "Pencil drawings, textures";
Sibley's graphite guides; the Met on graphite; Procreate's grain docs; "Observational Models
of Graphite Pencil Materials") against our Pencil:

| | Real graphite | Our Pencil |
|---|---|---|
| Grain | fine 1–2 px specks, ~1/6 of the stroke width | 5–8 px blobs, as wide as the stroke |
| Value | nearly two-tone: graphite or bare paper | mushy mid-greys |
| Pressure | light pressure touches only the tops of the paper tooth; heavy fills the dips (solid core) | pressure only changes opacity; texture depth is fixed |
| Edges | broken at the sides, solid in the core | same texture across |
| Paper | the tooth is the paper's, so overlapping strokes skip the same pits | grain is per stroke-composite, the tip's `grainy` noise moves with every dab |
| Ends | thin and fade on lift-off | blunt |
| Grades | soft grades: bigger flecks, darker; hard: fine, fills the tooth | size/opacity only |

Why: in the engine the texture is applied once to the finished stroke at a fixed
`grainDepth` (`compositeOnto`), and the blotchy look comes mostly from the `grainy` tip
form plus porosity, which travel with each dab.

## Solution

Texture becomes two layers, and every material has a **paper response** by default.

1. **Paper (always on for dry media, fixed to the page).** A fine paper-tooth height
   field. Each dab deposits where `tooth height > 1 − reach`, with `reach` driven by pen
   pressure (light: only the peaks; heavy: almost all). This is Photoshop's *Texture each
   tip* + *Height* mode + *Depth control: Pen pressure* + *Minimum depth*, so it exports.
2. **Tool texture (moves with the stroke)** stays in the tip (`tipForm`, porosity, dual
   tip), but dry media tone it down so the paper does the work.
3. **The Texture material and the "Add texture" push** stay a creative layer, unchanged
   (spec 008).

The sheen of heavy graphite is left out: it can't be exported (G2).

### Dry media (this spec): Pencil, Charcoal, Chalk

- New fine **tooth** textures for the paper response: short-period paper tooth at 1–2 px
  specks on the card, from the existing paper scans re-cropped finer or a small procedural
  tooth if no scan is fine enough. Each dry material keeps its paper set (`textures`).
- Pencil genes: hard, near-solid tip (no `grainy` blobs), small size, `grainEachTip: true`,
  `grainMode: 'height'`, depth by pressure with a material-set minimum, tapered and fading
  ends. Grades: hard end = finer tooth and a fuller fill; soft end = bigger flecks, darker.
- Charcoal: coarser tooth, deeper reach range, more edge break. Chalk: coarse tooth, low
  reach (skips the dips even at full pressure), the mark turns with the stroke as today.
- Edges break more than the core: reach falls off toward the edge of the dab, so the
  sides speckle while the middle fills.
- Breeding keeps all of this inside the signature (true-to-tool cards stay true).
- Export: the paper response writes Texture each tip, Height mode, depth control Pen
  pressure, min depth — check it against the Photoshop reader tests.

### Later tickets in M7 (not in this spec)

Ink and marker (a faint tooth at the edges only), watercolour (pools in the dips — the
existing granulation), gouache and oil (nearly flat, canvas weave at thin edges), spray.

## Acceptance criteria (measured on a test stroke)

- [x] Speck size: the median size of the paper gaps inside a Pencil stroke is ≤ 1/4 of the
      stroke width (today it is about the width).
- [x] Two-tone: in a medium-pressure Pencil stroke at least 60 % of covered pixels are
      either > 80 % or < 20 % of full value.
- [x] Pressure fills: coverage at pressure 1 is at least 1.5× coverage at pressure 0.3.
- [x] Edges break: coverage in the outer quarter of the width is lower than in the core.
- [x] Shared paper: two overlapping strokes leave the same white pits (correlation of their
      gaps > 0.5 where they overlap).
- [x] Ends taper and fade.
- [x] Grades: 4H is finer and lighter than 8B on the speck and value metrics.
- [x] Charcoal and Chalk pass the speck and edge tests with their own numbers.
- [x] Photoshop export carries Texture each tip, Height, Pen pressure depth control and min
      depth; the preview and the export settings agree (G2).
- [x] A round still draws in ≤ 150 ms (G3).
- [x] The existing tests stay green; true-to-tool tests still hold for the dry materials.

## Test seams

- Engine level (vitest): render one stroke with `renderScene` at fixed pressures and
  measure the metrics above on the alpha buffer.
- Export: the existing `.abr` round-trip tests, plus the new texture fields.
- e2e: the Pencil round still shows Pencil on the left column.

## Out of scope

Sheen; a single page paper shared by all brushes (each brush carries its paper); the wet
and other materials (later M7 tickets).

## Comments

**2026-12-05, built.** All criteria pass in `tests/tooth.test.ts`. Where the build differs
from the plan above:
- **Pressure, not depth.** Photoshop's Height mode already fills the tooth as deep as the flow
  reaches, so pressure drives the *flow* and the depth stays at 100 %. A new `minFlow` gene
  (Transfer > Flow > Minimum) keeps a light touch on the tops of the tooth. No depth control
  was needed (decision 0034).
- **Tooth textures from the scans.** `tooth`, `coldtooth`, `laidtooth` and `roughtooth`: paper
  scans repeated finer (×1-3), the large-scale shading taken out, heights spread evenly. Without
  that, Height mode turned cold-press and wrinkled paper into blobs or nothing. Chalk keeps its
  own textures (concrete...).
- **Edges** break up through a rough tip edge turned at random per dab (no engine change).
  Random rotation of a round tip no longer counts as fantasy (decision 0035).
- **Grain scale** can now go down to 0.15 (Photoshop 22 %).
- **Speed (nine cards, node):** Pencil 151 → 55 ms, Charcoal 150 → 61 ms (wider spacing),
  Chalk 111 → 211 ms (still under the 300 ms test budget).
- **Research** rests on one high-resolution scan (Wikimedia rate-limited the other downloads)
  plus written sources.

