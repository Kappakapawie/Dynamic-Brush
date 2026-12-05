# Design

Vision: `README.md`. Decisions: `docs/DECISIONS.md`.

## Modules

All engine modules are plain TypeScript under `src/engine/`, with no DOM or framework
imports, so they run in Node tests and in the browser alike.

| Module | Job | Interface (seam) |
|---|---|---|
| `brush` | The genome: every setting, its range and default, grouped into steps; the 40 textures (`GRAIN_GROUPS`) | `Brush` type, `STEPS`, `defaultBrush()`, `GRAIN_TYPES` |
| `material` | The real tools you start from, each with a signature of narrow bands (spec 004) | `MATERIALS`, `materialBrush(id)`, `anchor(brush)`, `become(brush, id)`, `materialOf(brush)` |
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

**Wet mixing (spec 005).** One gene, `wetness` (0 dry to 1 very wet, Flow part). At 0 the
stroke paints over, exactly as before. Above 0 the stroke buffer sees the canvas under the
stroke (`under`, minus the paper, so bare paper is never smeared in as paint) and works dab
by dab while the brush moves: the brush load picks up the colour under it (more with
wetness), each dab mixes in paint dragged from a little way back along the stroke (smear,
from wetness 0.15), very wet paint also melts into the colour right under it (from 0.5),
and edges soften as wetness rises. Nothing flows or drips after the stroke. The big canvas
mixes with what you painted before. Brushes with wetness > 0 export as Photoshop **Mixer
Brush** presets (tool options `MixB` in the .abr, keys and order learned from the user's own
preset): wetness maps to Wet/Load/Mix along Photoshop's named combinations (Dry 0/50/0,
Moist 10/50/50, Wet 50/50/50, Very Wet 100/50/100), with load-after-stroke and clean on.

**Real-media effects (spec 006).** Four settings, all 0 by default (0 renders exactly as
before), applied to the finished stroke in `StrokeBuffer.mediaPass`: **granulation** (Grain:
pigment settles into the dips of a seamless paper-noise tile, more where the wash is thin),
**blooms** (Flow: pale cauliflower spots with dark rims, seeded by where the dabs fall so a
stroke always blooms the same way), **bleed** (Flow: the coverage feathers out unevenly past
the stroke in the stroke's average colour, pigment gathers at the rim) and **ink pooling**
(Flow: darker where the nib started and where it is now). They work on buffers the size of
the stroke's box with cached noise tiles, so live drawing stays as fast as plain watercolour.
Photoshop can't store them: export writes the closest settings (granulation → watercolour
paper texture, bleed above 0.3 → wet edges) and the export panel lists what is preview only.
Wet effects stay smooth (decisions 0024, 0025): soft clumps, halos and pooled rims; fine noise
and paper grain are for dry media only, so Watercolour has no paper grain (only its smooth wash textures) and Oil at most a faint
canvas weave.

## Materials (spec 004)

You start from a real tool: Ink, Pencil, Charcoal, Chalk, Dry brush, Gouache, Watercolour,
Marker, Spray, Oil or Texture. Each material has a **signature**: the settings that make the real tool
what it is, each with a narrow band (ink: round, hard, solid, no second tip, width follows
pressure; watercolour: blotchy, soft, transparent, wet edges, little scatter, granulation, blooms and bleeding edges; marker: see-through even
colour, a hard constant nib (chisel or bullet), darker where strokes overlap, ink pooling at
the ends; spray: soft
scattered dots that build up; oil: opaque, bristly, wet (0.35-1), so it blends with the
colours under it; and so on, all in `MATERIALS`). The brush carries its
material (`brush.material`, not a gene, not exported). Every bred card is **anchored**:
signature settings that left their band are folded back inside it (not onto the edge, so
they still vary), everything else explores freely. So an ink brush stays ink in every
round, while texture, pattern, colour and spread change; fantasy cards go wild only in the
free parts.

**Become…** (side panel) swaps the material: the new material's signature, everything else
kept, then a normal round around it (Back undoes it). Old saved brushes get the closest
material when loaded.

**Textures.** Texture is one material (no separate Bark/Stone/Crosshatch). There are 70
procedural seamless 128 px textures in ten groups (`GRAIN_GROUPS`): paper, fabric,
natural, mineral, pattern, built (brick, tiles, planks, tread plate, chain-link, asphalt),
liquid (drips, bubbles, splatter, oil slick, raindrops, caustics), wash (flat wash, wet-in-wet,
backrun, tide line, pigment clumps, salt burst: smooth watercolour pigment patterns), organic (skin, feathers,
snakeskin, cells, lichen, fingerprint) and cosmic (stars, nebula, crystals, glitch, circuit
board, runes). Realistic cards lean to real surfaces (paper, fabric, mineral, built, liquid,
organic: `REAL_GRAINS`), fantasy cards to patterns, natural forms and cosmic
(`FANCY_GRAINS`); the Texture material and wild rounds pick from all. Each material lists its **own textures** (`textures`: papers for ink and pencil, walls for
spray, canvas for oil, the wash group for watercolour...). Realistic (left) cards always use
one of them; fantasy (right) cards mostly explore other textures; a card with a foreign texture
is always placed right of the tool's own (decision 0027). `tools/material-sheet.ts` writes a test sheet to judge every material by eye.

**Real and unreal textures (spec 008, decision 0030).** 94 textures in eleven groups (90 + the four paper tooths of spec 009). Real
(`REAL_GRAINS`): paper, fabric, natural, mineral, built, liquid, wash, organic; 47 of them are
CC0 photo scans (`SCANS` in `src/engine/scans.ts`, built by `tools/build-scans.py`; credits in
`docs/TEXTURE_CREDITS.md`), turned, mirrored and shifted by the texture's variation setting.
Unreal (`FANCY_GRAINS`): pattern, cosmic and dream, all generated. The Texture material puts
real textures on the left and unreal ones on the right; its other settings move a third as
far. **Always new:** each card takes a texture from its column's pool that the picked card and
no earlier card in the round shows (`freshTexture`); the close card, "Your texture" cards, a
kept or locked texture and Fine-tune keep yours.

**Texture mixing (spec 008, decision 0031).** Settings `mixOn`, `mixType`, `mixSeed`,
`mixMode` (multiply, overlay, bigsmall, inside, morph, collage), `mixInvert`, `mixAmount`,
`mixScale` (snapped to ½-4). `grainRecipe` carries the mix; `makeGrain` merges the two tiles
(`mixGrain`) into one that spans `grainSpan` single tiles; painting, previews and the exported
pattern all use that one tile. Labels name both ("paper × laid", "lichen in bark", "bark collage
with stars"). `mixByColumn` breeds mixes by column; `crossTextures` mixes two crossed cards' textures.

**True to the tool (spec 007).** Every material except Texture has a **grade axis**
(`grades`: two ends interpolated by a grade 0..1, plus names): Pencil 4H → 8B, vine →
compressed charcoal, hard → soft pastel, fine liner → brush pen, scratchy → loaded dry
brush, thin → thick gouache, light glaze → rich wash, fine → chisel marker, airbrush →
spray can, oil glaze → impasto. `trueToTool(material, grade, from)` builds a card that is
exactly the tool at that grade, taking only the size (relative, ×0.5-2) and the tool's own
texture from your pick. Every round of a graded material leads with two such cards (one near
your grade, one far from it), placed in the left column; so after any number of fantasy
picks there is always a real pencil to click back to. Their label names the grade ("Pencil 6B ·
paper texture", `cardLabel`); `isTrue` tells whether a card still is exactly true. A true card
that is too faint (a darkening mode on dark paper) switches to normal mode, then to the strong
end of its grades. Pencil draws with graphite on the tops of the paper tooth (decision 0029,
reworked in spec 009 below).

**Every mark has texture: dry media (spec 009, decision 0034).** Texture is not only for the
Texture material: a real medium always meets the paper. Pencil, Charcoal and Chalk now catch a
**paper tooth** the way real graphite does: light pressure marks only the tops of the tooth
(scattered fine specks), heavy pressure fills the dips too (a solid core), the sides break up
more than the middle, and the tooth stays on the paper, so crossing strokes skip the same pits.
How: each dab is textured (*texture each tip*) in **Height** mode at full depth, with flow
following pressure; Height mode fills the tooth as deep as the flow reaches, so pressure decides
how much paper shows. `minFlow` (Photoshop: Transfer > Flow > Minimum) keeps a light touch on
the tops of the tooth. The tips are near-solid with rough edges, turned at random per dab (a
hand turning the pencil), spaced 0.2-0.25 so the tooth doesn't fill by build-up. Grades: hard
pencils have a finer tooth and lighter, never-full marks; soft ones bigger flecks and darker.
Charcoal: a grainy tip on a rougher tooth; chalk: concrete-like grain and a low reach, so even
full pressure skips the dips. All of it exports as Photoshop texture settings.
**Tooth textures** (`tooth`, `coldtooth`, `laidtooth`, `roughtooth` in the paper group): real
paper scans repeated finer, the large-scale shading taken out and the heights spread evenly
over 0..1 (`toothGrain`), so every paper fills evenly with pressure. Random tip rotation only
counts as fantasy (and is only capped on realistic cards) as far as the tip has a direction
(`tipOriented`). Later M7 tickets give the other materials their own paper response.

## Evolution model

**Explore (the main screen).** Every card is a whole brush: breeding varies every step
that is not kept. The player keeps parts in plain words (Shape = tip; Texture = grain +
break-up; Motion = stroke + motion; Colour; Flow). Every card is its own experiment
(`exploreRound`, spec 003). The first `WILD_ROUNDS` (3) rounds from a material are all
wild, with colour and mixing switched on and off (`spice`), so the user sees the whole
range. After that a round has one close card, then cards that each keep one part of the
brush and change its partners (`PARTNER_TABLE`: keep colour -> new mixing; keep shape ->
new texture + motion; keep texture -> new shape + texture mode; keep motion -> new colour
+ scatter; keep flow -> new colour + shape; "style" = colour + flow kept, new forms),
then wild cards. Each card's tag says what it kept and what changed. Parts the user keeps
never change. It never narrows on its own. Candidates are picked to look different and
(toggle "Lively", on by default) to look lively: colour variety and layered mid-tones,
scaled by coverage so thin strokes don't win (`liveliness`). Fine-tune switches to small
variations only (`FINE`).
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

**Work on.** The opposite of Keep: every card in the next round changes the chosen parts
strongly (a new character in each: tip form, texture type...), and everything else stays
as your brush. One close card ("Slightly new ..."), seven "New ..." cards, still placed
realistic to fantasy. A part is either kept or worked on, never both; ♥ parts are not
worked on. Work on also offers two details inside Motion (`DETAIL_ASPECTS`): Spread
(scatter, both axes, count) and Jitter (size, angle and roundness jitter, flips). Working
on a detail changes only its settings, even while Motion is kept; with the realistic to
fantasy placement it runs tight (left) to wide (right).

**Realistic to fantasy, left to right.** Every Explore round (and Fine-tune and Surprise
me in Explore) runs from brushes that behave like real art tools on the left to ones that
go past them on the right. `fantasyScore` adds up what no real tool does: rainbow colour
shifts, heavy scatter, many dabs per spot, wild jitter, exotic blend/texture/break-up
modes. While breeding, two cards lean realistic (`tame`: natural ranges, normal modes,
one colour) and three go fantasy (`craze`: two to four fantasy traits), touching only
settings the card may vary. Then `placeByFantasy` puts the eight cards in the grid by
their score. The middle and fantasy columns ramp up over `RAMP_ROUNDS` (8): the fantasy
column starts with one mild trait and reaches two to four full ones; the left column is
always fully realistic. Your brush stays top-left, the two most realistic below it, the three most
fantastic in the right column. Column labels sit above the grid (hidden below 720 px,
where the grid has two columns).

**♥ Heart.** Hearting a card picks it and finds what makes it special (`findSpecial`):
each aspect is set back to the brush it grew from, one at a time, and the aspects whose
loss changes the tiny look most are special. A line shows them as chips the user can
correct. While a heart is active those aspects stay on every card except "Closer to ♥";
the rest explores ("New around ♥"). The heart is saved in the history snapshot.

**No faint brushes.** Every card must show at least `MIN_INK` paint on the tiny look (and
60% of the parent's). A card still too faint is repaired step by step (`FADERS`: flow and
opacity, fade/tilt controls, grain depth and mode, scatter, colour jitter, spacing, thin
tips, texture off), touching only settings that card may vary; a parent that barely paints
is repaired before breeding, so a faint pick can't spread.

**Colours and themes.** A colour row under the top bar, always visible: Brush colour (Photoshop foreground),
Second colour (background: colour mixing, the test strip, the second stroke) and Paper,
plus one-click themes (`src/ui/themes.ts`: Nature, Space, Beach, Fire, Neon city...) and a
random "Surprise" pair. A Photoshop brush stores no colour, so the export panel says which
foreground/background colours to set. Darkening blend modes (multiply, darken, colour and
linear burn) vanish on dark paper, as in Photoshop. So the brush's blend mode follows the paper
(`fitPaper`): on dark paper (lightness under 0.4) every darkening mode becomes its lightening
twin (screen, lighten, colour dodge, linear dodge) and back on light paper. The light brush
colours of the dark palettes stay light, and the exported brush paints the same way in
Photoshop on a dark canvas. Switching between light and dark paper refits the cards on screen.

**Explanations everywhere.** Every control has a mouse-over explanation (texts in
`src/ui/hints.ts`); the e2e fails if a visible button has none.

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

## Screen layout

The breeding screen puts the nine cards first: on a laptop all nine fit without scrolling
(the card board shrinks with the window height). The top bar holds Back, History, Surprise me, Save, and one group of My brushes, New and Done · Export. Under
it an always-visible colour row: Brush, Second and Paper pickers, 🔀 Shuffle (loops through the
palettes every `SHUFFLE_MS`, 3 s, until switched off or a colour is picked), the themes.
Each palette has one second colour and paper and four brush colours (`brushes`): clicking an
active palette moves to its next brush colour, dots next to the palette name show which one is
on, and Shuffle steps through every brush colour of a palette before the next palette. Then as swatch
buttons (name on hover, the active theme's name next to them), 🎲 and Plain paper. A side
panel holds the steering. At its top a **head menu** (tabs that stay put while the panel
scrolls) chooses how the next cards change and what the panel shows: **Explore** (nine whole
brushes), **Fine-tune** (only small changes; same controls) and **Step by step** (steps and
locks). Below it:

- **Stroke bar** (above the cards, always there): says whether the cards play the standard
  test stroke or your scribble (and how many lines), with Undo last line and ↺ Default stroke.
  Drawing has limits (`src/ui/scribble.ts`) so a long drag can't freeze the page: a line ends
  by itself at 2.5 card widths or 500 points ("line stopped at max length"), all lines together
  hold at most 6 card widths (the oldest drop out), and a big-canvas stroke ends at 4 canvas
  widths; you lift and paint on.
- **Steer**: one row of aspect chips replaces Keep and Work on. A click cycles a main part
  free → 🔒 keep → ✎ work on → free; Spread and Jitter (details inside Motion) cycle
  free → ✎ work on, so they can be worked on while Motion is kept.
- **Push**: chips like Steer. Switch on as many as you like (an opposite, e.g. Smoother edges for
  Rougher edges, switches its partner off); they stay on and every round pushes a bit further their
  way. Several pushes add up into one combined push (`combineNudges`, `OPPOSITE_NUDGE`).
  **Tighter taper / Wider taper** set how the width answers pressure: a tight taper turns size
  to follow pressure and lowers the minimum size (a hairline at a light touch), a wide one raises
  it (the line stays full). A push may also set a choice (`sizeControl: 'pressure'`).
  **Less broken** (opposite of More broken) mends a split-up stroke: second tip off, fewer holes,
  smaller gaps, less size jitter. Names say what they change: Rougher/Smoother *edges*, More/Less
  *scattered* (was Tighter), so a coherent stroke is Smoother edges + Less scattered + Less broken.
- **Options**: Lively (in Explore and Fine-tune), Play all, Mouse pressure.
- **Material** (at the very bottom): the current tool and Become… the others.
- The ♥ "Seems special" chips appear under Steer; Step by step shows its steps and locks there.

Below 860 px the panel folds into a "Steer ▾" bar above the cards; below 560 px the grid has
two columns (no column labels) and the card buttons stack down the right edge. Card buttons
(♥ ▶ + ⤢) are always visible.

**Saving files.** Inside a claude.ai artifact a page can't download by itself: exports go
through the viewer's `downloads` capability, and an `.abr` (not an allowed type there) is
wrapped in a `.zip` (`src/ui/zip.ts`). Elsewhere it is a normal browser download.
