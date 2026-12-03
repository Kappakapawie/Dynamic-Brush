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
| `evolve` | Breeding within one step: mutate, cross, locks, Explore strength, word nudges | `breed(parents, step, opts, seed) -> Brush[]` |
| `export` | PNG tip/grain; `.abr` writer (M1 spike) | `exportPng`, `writeAbr(brushes) -> Uint8Array` |

The UI (`src/ui/`, Svelte 5) holds the session: current step, nine candidates, picks,
locks, the scribble, the history tree and the saved library (IndexedDB).

## Rendering model (follows Photoshop)

A stroke is a row of **dabs** placed along the path every `spacing` x diameter. Each dab
stamps the tip mask, scaled/rotated/squashed, at its flow. Stamps accumulate in a
**stroke buffer** (alpha capped at the stroke's opacity unless Build-up), optionally cut
by a second tip (**dual brush**) and textured by the grain (**texture**, per tip or per
stroke). The finished stroke buffer is composited onto the canvas with the brush's
colour and blend mode. Colour dynamics vary the colour per dab.

## Evolution model

Each step owns a set of genes (settings). Breeding only changes genes of the current
step that are not locked. One pick: mutate around it; several picks: uniform crossover
then mutate. Mutation strength starts at the Explore level and shrinks with each round
spent in a step; Explore resets it. Word nudges are named directions (sets of gene
deltas) applied to all nine children.
