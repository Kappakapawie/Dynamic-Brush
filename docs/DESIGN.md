# Design

Vision: `README.md`. Decisions: `docs/DECISIONS.md`.

## Modules

All engine modules are plain TypeScript under `src/engine/`, with no DOM or framework
imports, so they run in Node tests and in the browser alike.

| Module | Job | Interface (seam) |
|---|---|---|
| `brush` | The genome: every setting, its range and default, grouped into steps | `Brush` type, `STEPS`, `defaultBrush(material)` |
| `random` | Seeded random numbers | `rng(seed)` |
| `tip` / `grain` | Procedural texture tips and grain patterns from settings | `makeTip(brush.tip) -> Mask`, `makeGrain(brush.grain) -> Mask` (cached by settings) |
| `stroke` | Path + brush + seed -> list of dabs (position, size, angle, roundness, flips, opacity, flow, colour, texture depth) applying spacing, Shape Dynamics, Scattering, controls (pressure, tilt, fade, direction) and Colour Dynamics | `planStroke(brush, path, seed) -> Dab[]` |
| `raster` | Dabs -> pixels: stamps the tip, applies grain per tip or per stroke with Photoshop texture modes, dual brush, wet edges, build-up, then composites the stroke onto the canvas with opacity/flow/blend mode | `renderStroke(canvas, brush, dabs, ctx)` |
| `evolve` | Breeding over one or more steps: spread of close-to-wild children, cross, keeps/locks, fine-tune, nudges, look-based selection | `breed(parents, { step, explore, fine, locks, nudge, look }, seed) -> Brush[]` |
| `export` | PNG tip/grain; `.abr` writer (M1 spike) | `exportPng`, `writeAbr(brushes) -> Uint8Array` |

The UI (`src/ui/`, Svelte 5) holds the session: mode (Explore or Step by step), kept
aspects, nine candidates, picks, locks, the scribble, the history and the saved library
(IndexedDB).

## Rendering model (follows Photoshop)

A stroke is a row of **dabs** placed along the path every `spacing` x diameter. Each dab
stamps the tip mask, scaled/rotated/squashed, at its flow. Stamps accumulate in a
**stroke buffer** (alpha capped at the stroke's opacity unless Build-up), optionally cut
by a second tip (**dual brush**) and textured by the grain (**texture**, per tip or per
stroke). The finished stroke buffer is composited onto the canvas with the brush's
colour and blend mode. Colour dynamics vary the colour per dab.

## Evolution model

**Explore (the main screen).** Every card is a whole brush: breeding varies every step
that is not kept. The player keeps parts in plain words (Shape = tip; Texture = grain +
break-up; Motion = stroke + motion; Colour; Flow). Each round fans out from the pick
(`exploreRound`): one close variation, then up to five focused cards that change ONE
part each at full strength (texture, shape, motion, colour, flow; kept parts are
skipped), then wild cards that change everything. Every card carries a tag
("New texture", "New shape", "Wild"...), so the user sees what moved. Changing one part
while the rest holds still is what made the user's experiments with keeping parts
interesting, so every round does it for them. It never narrows, so there is always a
real choice. Fine-tune switches to small variations only (`FINE`).
"Surprise me" makes all eight wild. About 3 settings change in a close card, 9 in a
clear one, 20 in a wild one.

**Look-based choice.** For each card a few candidates are made and the one that LOOKS
most different from the cards so far is kept, judged on a tiny low-resolution rendering
(`look`, draft tips and grain). Candidates with under 60% of the parent's paint are
rejected (retry up to 12 times), so no card is a near-empty stub.

**Step by step (advanced).** Breeds one Photoshop step at a time with per-setting locks;
steps loop (after Flow comes Tip again). In the Motion step, a control that would be
invisible gets its partner setting moved so it shows (angle control on a round tip gets
a flatter tip, and so on); the Motion demo stroke tilts the pen so tilt controls show.

**History tree.** Every round is a snapshot (`Snap`: pick, cards, tags, kept parts,
mode). Clicking an older snapshot restores it; breeding from there starts a new branch
instead of overwriting, so nothing chosen is ever lost (`layoutTree` draws the first
child on the same row, branches on new rows). Capped at 400 snapshots, saved with the
session.

**Speed.** Building a new tip or texture is most of the cost of a card, so tips and
grain are built at the lowest power-of-two resolution that still gives about one texel
per screen pixel (`resFor`), and the noise hash is unrolled.

Several picks: uniform crossover, then variation. Word nudges are named directions
(sets of setting changes) applied to all children, filtered to the parts being varied.
