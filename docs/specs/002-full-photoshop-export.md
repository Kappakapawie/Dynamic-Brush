Status: in-progress
Blocked by: None

# 002: Full Photoshop export

Milestone: M2. Goals: G2 (fidelity in Photoshop).

## Problem Statement

The `.abr` export (spec 001) carries the tip, shape dynamics, scattering, transfer, wet
edges, noise and build-up, and the user confirmed it imports and paints in Photoshop,
pen pressure included. Grain (Texture), Break-up (Dual Brush) and Colour variation
(Color Dynamics) are bred and previewed but dropped on export, so the brush the user
picked is not the brush they get.

## Solution

Write the missing sections into the `.abr`, using the layout of a reference brush the
user exported from Photoshop with all three on (`tests/fixtures/ps-texture-dual-colour.abr`).
The grain becomes a Photoshop pattern stored inside the same file; the break-up tip
becomes a second sampled tip.

## What the reference file shows

Blocks: `samp` (two samples: main tip and dual tip), `patt` (one pattern), `desc`, and a
trailing `phry` block (an empty `hierarchy` list; write it too).

Preset keys, in order (new ones in **bold**):
`Nm  `, `Brsh`, `useTipDynamics`, `flipX`, `flipY`, **`brushProjection`** (false),
`minimumDiameter`, `minimumRoundness`, `tiltScale`, `szVr`, `angleDynamics`,
`roundnessDynamics`, `useScatter` (+ its keys when on), **`dualBrush`**, `brushGroup`,
`useTexture`, **texture keys**, `usePaintDynamics`, `prVr`, `opVr`, **`wtVr`**, **`mxVr`**,
`useColorDynamics`, **colour keys**, `Wtdg`, `Nose`, `Rpt `, **`useBrushSize`** (true),
**`useBrushPose`** (false), **`toolOptions`**.

Every `brVr` also has **`Mnm `** (#Prc, the minimum).

- **Dual brush** (`dualBrush` Objc `dualBrush`): `useDualBrush` bool, `Flip` bool, `Brsh`
  (sampledBrush: `Dmtr` px, `Angl`, `Rndn`, `Nm  `, `Spcn`, `Intr`, `flipX`, `flipY`,
  `sampledData` = the second sample's id), `BlnM` enum `BlnM`/mode, `useScatter`, `Cnt `
  doub, `bothAxes`, `countDynamics`, `scatterDynamics` (brVr).
- **Texture**: `TxtC` bool (texture each tip), `interpretation` bool (true), `textureBlendMode`
  enum `BlnM`/mode, `textureDepth` #Prc, `minimumDepth` #Prc, `textureDepthDynamics` brVr,
  `Txtr` (Objc `Ptrn`: `Nm  `, `Idnt` = pattern id), `textureScale` #Prc, `InvT` bool,
  `protectTexture` bool, `textureBrightness` long, `textureContrast` long.
- **Colour**: `clVr` brVr (foreground/background jitter + control), `H   ` #Prc (hue),
  `Strt` #Prc (saturation), `Brgh` #Prc (brightness), `purity` #Prc, `colorDynamicsPerTip` bool.
- **`toolOptions`** (Objc `PbTl`): `brushPreset` true, `flow` 100, `Smoo` 0, `Md` enum
  BlnM/Nrml, `Opct` 100, smoothing keys as in the reference, `usePressureOverridesSize`
  false, `usePressureOverridesOpacity` true, `useLegacy` false. Carries the bred blend
  mode, opacity and flow (so "Include Tool Settings" works).
- **Pattern** (`patt` entry): u32 length, u32 version 1, u32 mode 3 (RGB), u16 h, u16 w,
  unicode name, pascal id (36 chars), then a VMAL list (version 3, rect, 24 channel slots,
  3 written channels, 8-bit, RLE). Write the grain as RGB with three equal channels, like
  the reference.
- Blend mode enums: Height `Hght` and Overlay `Ovrl` are seen in the file. The others use
  Photoshop's standard codes (Mltp, Sbtr, Drkn, CDdg, CBrn, linearBurn, hardMix,
  linearHeight); check them by a round of imports.
- Controls: size and opacity set to pen pressure read `bVTy` 2 (confirms our map). Angle
  reads 6 (we map 6 = initial direction; the user confirms what they picked).

## User Stories

1. As a user, I want my grain in the exported brush, so that the texture I bred shows in Photoshop.
2. As a user, I want my break-up in the exported brush, so that the broken edges I bred show in Photoshop.
3. As a user, I want my colour variation in the exported brush, so that strokes shift colour as they did in the preview.
4. As a user, I want the blend mode, opacity and flow to come with the brush, so that it paints the same without fiddling.
5. As a user, I want a test file with one brush per texture mode and dual mode, so that I can check the modes in one go.

## Implementation Decisions

- `abr.ts` grows: write N samples, a `patt` block with any number of patterns, the
  `phry` block, and the new preset keys above. The reader learns `patt` and the new keys.
- The breakup tip (`dualRecipe`) is cropped like the main tip and stored as a second sample.
- Pattern pixels: export the raw grain (`makeGrain`, not `grainAdjust`) and write
  invert / brightness / contrast as Photoshop's own `InvT`, `textureBrightness`,
  `textureContrast`, so the user can still edit them.
- Grain scale: our grain tile is 128 px; `textureScale` = our scale relative to that tile.
- The samples tool writes `dynamic-brush-modes.abr`: one brush per texture mode and per
  dual mode, plus one with fade, tilt and direction controls, for the user to check.

## Testing Decisions

- Unit: the reader parses the Photoshop reference and finds the dual sample, the
  pattern and every new key with the right value. A round trip writes and reads back a
  brush with grain, dual and colour on, including pattern pixels.
- Layout: our output and the reference have the same key order and block structure
  (compared by the dump tool, like spec 001).
- User check in Photoshop: the samples file imports; each mode looks like its name; tip
  and pattern look like the preview.

## Out of Scope

Procreate export (M3), wet mixing (M4), calibrating our preview modes to match Photoshop
pixel for pixel (backlog, needs reference strokes).

## Comments

- 2026-12-03: Built. The writer adds the dual tip as a second sample, the grain as an RGB
  pattern (128 px, `textureScale` = grain scale x 150%), texture, dual, colour and
  `toolOptions` keys, `Mnm ` in every `brVr`, and the `phry` block. A test checks that
  our preset has exactly the reference's key layout. Sample ids are now 36 characters
  (8-4-4-4-12) like Photoshop's (M1 wrote 32 and Photoshop still accepted them).
  `npm run samples` writes `samples/dynamic-brush-modes.abr` (10 texture modes, 8 dual
  modes, size fade, size tilt, angle direction, angle initial direction, colour jitter)
  and `samples/modes-preview.png` (our preview of the same brushes). Waiting for the user
  to import it. Open: which mode enums Photoshop accepts beyond Hght/Ovrl; whether white
  in the pattern means "takes paint" as in our preview; the angle control index (6 = initial
  direction?). Our preview shows little texture for overlay, dodge, burn, hard mix and
  linear height on black paint; calibration stays in the backlog.
- 2026-12-03: The user imported `dynamic-brush-modes.abr`: all brushes load, and Texture,
  Dual Brush and Color Dynamics switch on and off per brush as written. Still open: mode
  names per brush, stroke look vs `modes-preview.png`, angle control index.
- 2026-12-03: User's strokes: texture shows and the first three texture brushes differ from
  each other; the fourth (overlay on black) is solid, as in our preview. Two dual brushes
  painted solid with clean edges (no visible break-up). The user reports the mode does
  not seem to change between brushes; waiting for screenshots of the Texture and Dual
  Brush panels to see which mode Photoshop shows. Even width is expected: the modes file
  turns size pressure off so the modes are easier to compare (not said to the user up front).
- 2026-12-03: Panel screenshots from the user: #6 shows Texture Mode "Color Burn", #7 "Linear
  Burn", #10 "Linear Height" (with #9 "Height" earlier), depth 85%, scale 150%, each tip
  off, as written. So the enums `CBrn`, `linearBurn`, `linearHeight`, `Hght` are right.
  #11 (dual multiply) paints with ragged, broken edges in Photoshop's preview: the dual
  tip works. Photoshop's thumbnails (white paint) vs our `modes-preview.png` (black paint):
  texture shows in both for multiply, subtract, darken, linear burn; solid in both for
  overlay, colour dodge, colour burn, hard mix; Height and Linear Height are solid in
  Photoshop but slightly textured in ours. Dual: broken in both for multiply, darken,
  linear burn; solid in both for overlay, colour dodge, colour burn; hard mix and linear
  height are solid in Photoshop, broken in ours. Still open: angle control index, colour
  jitter and fade/tilt strokes.
- 2026-12-03: "DB Angle initial direction" (written with bVTy 6) shows Control: Direction
  in Photoshop, so 6 = Direction and initial direction is most likely 7; the map is
  swapped (so the user's reference brush used Direction for angle). Fade paints a
  tapering drop-like stroke; colour jitter varies hue, saturation and brightness per dab.
  Both work. Waiting: the regenerated modes file's "DB Angle initial direction" should now
  show Initial Direction.
- 2026-12-03: User painted both angle brushes from the regenerated file. "Initial direction"
  (7) paints like a calligraphy pen: the flat tip keeps the angle of the first movement,
  so width swells and thins with direction. "Direction" (6) keeps a constant thin line
  that turns with the path (spikes at sharp zigzag turns). Both as intended: control map
  confirmed. Export side of M2 is done; left: preview calibration for four modes (backlog).
- 2026-12-03: Calibrated: Height, Linear Height and Hard Mix now depend on paint strength
  (dab flow x opacity for dual and per-tip texture, coverage for stroke texture): solid at
  full strength, high points only when weak. `modes-preview.png` now matches Photoshop's
  thumbnails for all 10 texture and 8 dual modes (textured/broken vs solid). Left for
  M2's done-when: the user's side-by-side stroke check.
