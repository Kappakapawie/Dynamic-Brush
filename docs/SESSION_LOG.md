# Session log

Newest at the top. Each entry: date, done, next, blockers, spec status.

## 2026-12-05 (spec 009: every mark has texture, dry media)

- **Done:** Studied real graphite (a Commons hatching scan, graphite guides, Procreate grain
  docs) against our Pencil. Spec 009 (decisions 0034, 0035): Pencil, Charcoal and Chalk texture
  each dab in Height mode with flow following pressure and a new `minFlow` gene, on four new
  paper tooth textures made from the scans. Light pressure leaves fine specks on the tooth,
  heavy pressure fills it, edges break up, crossing strokes share the paper's pits, and it all
  exports to Photoshop. 137 unit tests (16 new in `tests/tooth.test.ts`), e2e passes.
- **Next:** The user judges the new pencil, charcoal and chalk. Then M7 tickets for ink and
  marker, watercolour, gouache and oil, spray.
- **Blockers:** Wikimedia rate-limits this container, so only one reference photo came through.
- **Spec status:** 009 done.

## 2026-12-05 (taper push)

- **Done:** Push pair Tighter taper / Wider taper (decision 0032): how much the line thins at a
  light touch. Then a Less broken push and clearer push names (decision 0033): Smoother edges,
  Less scattered. 121 unit tests, e2e passes.
- **Next:** The user tries the taper pushes and judges the scans and mixes.
- **Blockers:** None.
- **Spec status:** 008 done.

## 2026-12-05 (spec 008: real textures, always new, texture mixing)

- **Done:** The start screen previews the materials in the standard colours. Spec 008
  (decisions 0030, 0031): 47 realistic textures are CC0 photo scans (ambientCG, Poly Haven;
  `tools/build-scans.py`, `docs/TEXTURE_CREDITS.md`, ~770 KB); 12 new spacey "dream"
  textures; real left / unreal right; every card in a round gets a new texture; the Texture
  material keeps its tip near its start brush so the texture carries the card; six mix modes
  (multiply, overlay, big + small, inside, morph, collage) baked into one exported pattern.
  The environment now allows ambientcg.com and polyhaven hosts (approved by the user).
  119 unit tests, e2e passes.
- **Next:** The user judges the scans and mixes. Some large smooth scans (wrinkled paper,
  iridescent film) read softly at card size; scans are 128 px, so very large texture scales blur.
  Spray's airbrush end still looks clumpy.
- **Blockers:** None.
- **Spec status:** 007 done, 008 done.

## 2026-12-05 (spec 007: true to the tool)

- **Done:** Spec 007 (decision 0029). Every material but Texture has a grade axis (Pencil
  4H-8B, vine-compressed charcoal, fine liner-brush pen...); each round leads with two cards
  built true to the tool at two grades, placed in the left column and labelled with the grade.
  Pencil got a fine subtract-mode paper tooth (it looked like ink in the cards). Round tests
  now expect the two true cards; new `tests/truetool.test.ts`; e2e picks right-hand Pencil cards
  for 4 rounds and checks the left column still says Pencil. 108 unit tests, e2e passes (the
  texture-speed test failed once under CPU contention, passes on a rerun).
- **Next:** The user judges the true cards. Spray's airbrush end looks clumpy rather than fine
  (worth a look); a very large picked size makes a wide "pencil" (size follows your pick, ×2 max).
- **Blockers:** None.
- **Spec status:** 006 done, 007 done.

## 2026-12-05 (spec 006: Marker and richer watercolour)

- **Done:** Looked at the Creative Market Procreate bestsellers (the page itself is behind a
  bot check; sales counts came from search results). Spec 006 (decision 0023), from the
  #1 (AquaReal watercolour) and #3 (Marker Studio alcohol markers): new Marker material;
  Watercolour granulates, blooms and bleeds; ink pools at a marker's ends. Export writes the
  closest Photoshop settings and names the preview-only effects. Milestone M5 added.
  103 unit tests, e2e passes. The texture-speed test failed once while all test files ran at
  once (CPU contention); it passes alone and on a rerun.
- **Next:** The user judges the Marker and Watercolour cards; more bestseller media from the
  backlog (paper backgrounds, stamps, lettering).
- **Blockers:** None.
- **Spec status:** 006 done.
- **Then:** the user found the watercolour less wet-looking. The fine per-pixel grit and the
  noisy feathering read as dry pigment; granulation is now soft clumps (no grit), bleed a
  smooth halo that keeps the darker pooled rim, and the start brush uses less of both.
- **Then:** the user's rule: wet looks are smooth clumps or runny liquid; noise and grain read
  dry (decisions 0024, 0025). Watercolour lost its paper grain and noise; Oil keeps at most a
  faint canvas weave.
- **Then:** six watercolour wash textures (decision 0026; 70 textures) used as Watercolour's
  own; textures now run from the tool's own on the left to others on the right (decision
  0027, the user's idea). The texture-speed test got a 20 s time limit (70 textures built six
  times passed vitest's 5 s default). 104 unit tests, e2e passes.
- **Then:** side panel: a head menu of tabs (Explore · Fine-tune · Step by step) at the top,
  Lively stays a switch, Material moved to the very bottom (decision 0028).

## 2026-12-04 (spec 005: wet mixing)

- **Done:** Spec 005 (decision 0022). New `wetness` gene: dry paints over, wet picks up and
  smears the colours under the stroke, very wet melts into them; wetness 0 renders pixel for
  pixel as before. New Oil material on the start screen; Gouache and Watercolour may get a
  little wetness; Wetter/Drier move it. Wet brushes export as Photoshop Mixer Brushes, keys
  learned from the user's `WetMixerBrush.abr` (now a test fixture). The evolve ramp test now
  averages 24 seeds with a 0.65 limit (was 6 seeds, 0.6; it sat on the edge by seed luck).
  94 unit tests, e2e passes.
- **Next:** The user exports an Oil brush and checks it in Photoshop (it should switch to
  the Mixer Brush and blend like the card). M2 Photoshop side-by-side check.
- **Blockers:** None.
- **Spec status:** 005 done (Photoshop check by the user still open).

## 2026-12-04 (spec 004: materials keep their identity)

- **Done:** Spec 004 (decision 0019). Each material has a signature of narrow bands and
  every card is anchored to it, so Ink stays ink, Watercolour stays a wash, and so on.
  Become… in the side panel swaps the material and keeps texture, colour and spread. Texture
  is one material; textures went from 16 to 40 (seamless, all different). The top bar shows
  the material. Test sheet `tools/material-sheet.ts`, bands tuned by eye. 83 unit tests, e2e
  passes.
- **Next:** The user plays each material and Become…, and says if any material still drifts
  or is too narrow. M2 Photoshop side-by-side check.
- **Blockers:** None.
- **Spec status:** 004 done.
- **Then:** four more texture groups at the user's request (built, liquid, organic, cosmic;
  six each, 64 textures; decision 0020). Cell textures cache their points per tile.
  Then: on dark palettes cards were dark on dark (darkening blend modes on dark paper); blend
  modes now follow the paper (screen/lighten/dodge on dark paper; decision 0021). The e2e checks
  all nine cards are visible on Forest night (4 of 9 were invisible before). 86 tests.

## 2026-12-04 (UX pass)

- **Done:** Downloads in the claude.ai artifact (downloads capability, .abr in a .zip;
  decision 0016). New screen layout (decision 0015): side panel with Steer (Keep and Work on
  in one cycling chip row), Push ▾ menu with what each push does, Options; Colours ▾ menu in
  the top bar; all nine cards fit a 1366×768 laptop; phone: folding Steer bar, 2 columns,
  stacked card buttons. e2e checks the menus, the Steer cycle and that card 9 fits. 63 tests.
- **Next:** The user tries the new layout and the zip download on claude.ai. M2 Photoshop
  side-by-side check.
- **Blockers:** None.
- **Spec status:** 003 done; this pass was small changes, no spec.
- **Then:** after the user's feedback, Push became switch chips (several at once, opposites
  exclusive, they stay on) and colours an always-visible row; Done · Export grouped with My
  brushes and New (decision 0017). 65 tests. Then a 🔀 Shuffle toggle at the start of the colour
  row loops through the palettes; each palette now has four brush colours (click it again, or
  Shuffle, for the next; decision 0018). 69 tests.
  A stroke bar above the cards replaces the top-bar scribble button: it always says what the
  cards play, with Undo last line and ↺ Default stroke.
  Fixed: a very long drag froze the page (every move replans the whole stroke); lines now
  stop at a maximum length and the total ink is capped. 72 tests.

## 2026-12-03

- **Done:** Bootstrap (skills, docs). Grill and spec 001 (breed and test) with tickets.
  Engine in TypeScript: procedural tips and grain, Photoshop stroke model (spacing,
  shape dynamics, scattering, texture modes, dual brush, colour dynamics, transfer,
  wet edges, build-up), breeding with locks, crosses, Explore and nudges, `.abr` v6.2
  writer and reader (checked against a real Photoshop file). Svelte UI: materials,
  7 steps, nine cards, draw to test, demo animation, big canvas, export, autosave and
  saved brushes. 29 unit tests, one browser e2e run. Nine cards draw in ~175 ms in
  headless Chromium. Private preview published as an artifact.
- **Next:** The user exports a reference brush with Texture, Color
  Dynamics and Dual Brush on, so M2 can learn those keys. Then: history tree, demo
  polish, texture mode calibration.
- **Blockers:** None. Update: the user confirmed all 7 test brushes load and paint in Photoshop
  (ticket 01 done, decision 0007).
- **Later the same day:** the user sent a Photoshop brush with Texture, Dual Brush and
  Color Dynamics on; spec 002 (M2) written from it and built: the `.abr` now carries
  grain (as a pattern), break-up, colour and tool options. Test file
  `samples/dynamic-brush-modes.abr` sent to the user. The user checked it in Photoshop:
  all texture and dual modes, fade, colour jitter, direction and initial direction work
  (direction/initial direction indices were swapped and fixed). Then calibrated the
  preview for those four modes. Next: the user's side-by-side check; M1 history tree.
- **Then:** the user found breeding narrowed to near-copies and that single steps
  (Motion) gave nine near-identical cards. Rebuilt as Explore (whole brushes, varied
  every round, look-based choice, Keep toggles, Fine-tune) with steps as an advanced
  mode (decision 0008). Then: start-screen previews of every material, card labels in plain words, 16
  procedural textures (decision 0009) and 4 new materials (bark rub, stone, crosshatch,
  watercolour); cards in a round now differ in tip and texture, not only numbers.
- **Then:** focused Explore rounds (each card changes one part and says which, decision
  0010) and a branching history tree of snapshots. Rounds had become slow (nine cards
  ~1.2 s in the browser); tips and grain are now built at the resolution the card needs
  and the noise hash is unrolled: nine cards ~270 ms, a whole round under 1 s. Fixed
  draft grain being tiled 16x too small. 47 unit tests, e2e passes.
- **Next:** the user tries focused rounds and the history tree, and says what was
  interesting about keeping parts; the side-by-side Photoshop check (M2).
- **Then:** the user found Colour + Flow keeps give brushes that are "almost art itself"
  and asked that every card be its own experiment, that early rounds vary a lot, and for
  a ♥ that finds what's special. Spec 003 (M1.5) and a test sheet; the user: "gave me the
  aha". The user hit a destroyed brush after many Crosshatch rounds (compound fades, low
  flow, harsh texture modes): fixed paint floor and repair. Then spec 003 built
  (decision 0011). 53 unit tests, e2e passes.
- **Then:** the user mistook an active scribble for broken brushes. A new or continued
  brush now always starts on the default stroke, and the reset button is highlighted
  ("✎ Your scribble · ✕ Default stroke").
- **Then:** cards run from realistic (left, like real tools) to fantasy (right), three
  columns with labels, experiments and ♥ kept (decision 0012). 56 unit tests.
- **Then:** "too extreme too quickly": craziness ramps up over 8 rounds, left column always
  realistic. "Work on" chips: every card changes that part, the rest stays (decision 0013).
  59 unit tests, e2e covers Work on.
- **Then:** every control got a mouse-over explanation (e2e checks it). A colour bar with
  Brush colour / Second colour / Paper and 14 one-click themes plus a random one; the export
  says which colours to set in Photoshop (decision 0014). 60 unit tests.
- **Then (2026-12-04):** the user found spread and tip tightness hard to adjust because
  they were mixed into other settings: Work on now has Spread and Jitter as their own
  parts, which work even while Motion is kept. 61 unit tests, e2e covers Spread.
- **Next:** the user tries per-card experiments, ♥, the columns, Work on (with Spread and
  Jitter) and themes; tune `PARTNER_TABLE` from that.
  M2 side-by-side Photoshop check.
- **Spec status:** 003 done. 002 in progress (export and calibration done, side-by-side check left). 001 in progress. Tickets 01, 02 and 04 done; 03 and 05-09 in progress.
