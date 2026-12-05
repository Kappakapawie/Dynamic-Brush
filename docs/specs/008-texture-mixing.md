Status: done
Blocked by: None

# 008: Texture mixing, and a Texture material that is all about the texture

Milestone: M6 (Texture mixing). Goals: G1 (more surprising brushes without sliders), G2 (the
mix exports exactly), G3 (rounds stay fast).

## Problem Statement

A brush has one texture. Photoshop can only hold one texture pattern per brush, so we never
combined two. But our textures are generated: two of them can be merged into a new texture
and baked into that one pattern. The user: "if you did some texture merging into a new
texture, then the possibilities are endless".

The user, on the Texture material: "it really should be all about the texture - so left side
is realistic textures as paper, leaves, tire tracks, asphalt, bark, stone, cardboard, skin,
hair / fur. you name it. And the right side should be rather unrealistic textures - way more
spacy and creative - something you might not find in nature." And: "the exploration of
textures kinda stagnates - I want it to always look for new textures unless fine-tune or
texture is locked." Today a texture is only replaced now and then, so rounds keep showing
the same bark; and leaves, bark and fur count as "fancy" while they are real surfaces.

## Solution

### Part A: real on the left, unreal on the right, always new

A1. **Two texture worlds.**
   - **Real** (`REAL_GRAINS`): everything you find in the world: paper, fabric, natural (bark,
     leaves, fur...), mineral, built, liquid, wash, organic, plus new real ones: **tyre tracks,
     hair, fallen leaves, gravel, rope, fish scales, tree rings, peeling paint**.
   - **Unreal** (`FANCY_GRAINS`): things not found in nature: cosmic, the graphic patterns, and
     a new **dream** group of spacey textures: **aurora, wormhole, fractal, plasma, galaxy
     spiral, lightning, iridescent film, sound waves, topographic contours, moiré, kaleidoscope,
     liquid chrome**. (70 → 90 textures.)
A2. **The Texture material is all about the texture.** Left (realistic) cards: always a real
   texture. In between: real early, then either. Right (fantasy) cards: always an unreal one
   (or, with mixing, a mix with at least one unreal texture). The tip, colour and motion of a
   Texture card change little; the texture is what explores.
A3. **Always new textures.** In Explore, every new card gets a texture different from the card
   you picked, and no two cards in a round share one, for every material (graded materials
   choose among their own textures on the left; a tool with a single own texture keeps it).
   Textures stay put when the Texture part is kept/locked, in Fine-tune, and on the close card
   ("A little different").

### Part B: mixing

1. **A second texture on the brush** (Grain part, new settings, appended last; off by default):
   - `mixOn`: mixing on/off.
   - `mixType`, `mixSeed`: the second texture (any of the 70) and its variation.
   - `mixMode`: how the two combine:
     - **multiply**: both show at once (canvas weave with paper grain on top);
     - **overlay**: the second one lifts and deepens the first's contrast;
     - **big + small**: the first gives the large structure, the second a fine surface on it
       (cracks filled with sand);
     - **inside**: the second texture appears only in the high parts of the first (moss in
       the ridges of bark); `mixInvert` puts it in the low parts instead;
     - **morph**: a smooth in-between of the two shapes (halfway from brick to stone).
     - **collage** (added by the user while building): pieces of the second texture cut out
       as with scissors (straight edges) or torn, turned at random and pasted over the first,
       with a pale paper edge, like a magazine collage.
   - `mixAmount` 0..1: how much of the second texture comes through.
   - `mixScale`: the second texture's size relative to the first, in whole steps (½, 1, 2, 3,
     4) so the mix still tiles seamlessly.
2. **The mix is one texture.** `makeGrain` builds the merged tile (cached by both recipes and
   the mix settings); everything that draws or exports a texture uses it, so painting,
   previews and the exported Photoshop pattern are the same picture. Export stays exact.
3. **Explore breeds mixes.** The new settings evolve like any other Grain setting. Crossing two
   cards with `+` whose textures differ gives some children the first card's texture mixed
   with the second card's.
4. **Columns (as decision 0027 and spec 007).** Left (true to the tool) cards may only mix two
   of the tool's own textures (pencil: paper + laid), or none; for the Texture material, two
   real textures. In-between cards lean to own textures early. Fantasy cards mix anything,
   more often as rounds heat up.
5. **Labels and Fine-tune.** A mixed card reads "paper × laid texture" (inside: "moss in bark
   texture"). Fine-tune shows the mix settings in the Grain part (texture pickers like the
   first texture).
6. **Off = as today.** `mixOn` false (and old saved brushes without the settings) render
   pixel-equal to today.

## Tickets

0. **Part A.** New real and dream textures; regroup `REAL_GRAINS`/`FANCY_GRAINS`; Texture
   material column rules; a fresh, unique texture per card unless the texture is kept, in
   Fine-tune or on the close card.
1. **Engine.** Genes; merged tile in `grain.ts` (five modes, seamless at every `mixScale`);
   cache key; pixel-equal when off.
2. **Breeding.** Mix genes in the Grain step; `+` crossing makes mixes; column rules for own
   textures; `describe()` words.
3. **UI + export.** Fine-tune controls (second texture picker); export bakes the merged
   pattern (check the round trip).
4. **Docs.** DESIGN, DECISIONS, MILESTONES (M6), SESSION_LOG.

## Testing decisions

- Unit (part A): Texture material: over 10 rounds, left cards always real, right cards always
  unreal; in Explore no card repeats the picked card's texture and no two cards in a round
  share one; with Texture kept, or in Fine-tune, the texture stays. Every new texture tiles
  seamlessly and builds under 40 ms.
- Visual (part A): a sheet of the new real and dream textures, judged by eye.

- Unit: `mixOn` false and a brush saved without the settings are pixel-equal to today.
- Unit: every mode at every `mixScale` tiles seamlessly (left edge matches right edge, top
  matches bottom); a mix differs from both of its inputs; `mixAmount` 0 equals the first
  texture alone.
- Unit: "inside" puts the second texture only where the first is high (low with invert).
- Unit: the exported .abr pattern equals the merged tile.
- Unit: left cards of a graded material only ever mix two of the tool's own textures; over 20
  hot rounds, fantasy cards show mixes; crossing two cards with different textures gives at
  least one child that mixes both.
- Speed: building a mixed tile stays under 40 ms; nine mixed cards stay under the 300 ms test
  bound.
- Visual: a sheet of mixes (each mode, a few pairs) judged by eye.
- e2e: Fine-tune shows the mix controls; switching mixing on changes the preview.

## Out of scope

- Mixing three or more textures (a mix of a mix).
- Importing your own image as a texture (backlog).
- Procreate export (M3).

## Comments

- 2026-12-05, built: approved as written, with three changes from the user during the build:
  (1) realistic textures are **real CC0 photo scans** (ambientCG, Poly Haven) instead of
  invented ones (decision 0030); the eight new real textures came along as scans, and hair and
  fish scales stay generated (no scan found), as do feathers, cells and fingerprints; (2) a sixth mix
  mode, **collage**; (3) none. Reality differed from the spec in one place: Fine-tune has no
  settings panel (it is small-step breeding), so there is no texture picker; the mix settings
  appear with the other texture settings in Step by step → Grain and evolve there. The Texture
  material's tip, colour and motion stay within a third of its start brush, and its signature
  keeps the texture readable (no per-dab texture, no lowered contrast, printing modes, scale
  0.5-2). `tests/texture-explore.test.ts` and `tests/mix.test.ts` cover the testing decisions;
  the e2e checks the Grain step's mix setting and a Texture round (new textures, mixes).
