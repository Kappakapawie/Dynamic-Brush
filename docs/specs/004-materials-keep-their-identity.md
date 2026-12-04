Status: done
Blocked by: None

# 004: Materials keep their identity

Milestone: M1.5. Goals: G1 (a newcomer gets a brush they keep: a brush that stays the tool
they picked is easier to steer), G3 (speed: anchoring is a clamp, no extra renders).

## Problem Statement

The starting material only seeds the first round. After a round or two an Ink brush can turn
into something that no longer looks or behaves like ink, because every setting is free to
drift. The user wants the tool they picked to stay that tool ("an ink brush will always look
like an ink brush") while the rounds explore everything around it: texture, a pattern, colour,
spread. The start screen also mixes real tools (Ink, Charcoal) with single textures (Bark rub,
Stone, Crosshatch); textures should be one category, "Texture".

## Solution

1. **Each material has a signature.** The settings that make the real tool what it is, each
   with a narrow band (decided with the user: a narrow band, not fixed). Every card in every
   round is anchored to its material's signature; everything else explores as today (Steer,
   Push, ♥, realistic → fantasy, Lively).
2. **Signatures come from how the real tools behave** (research below).
3. **Texture is one material.** Bark rub, Stone and Crosshatch leave the start screen. "Texture"
   is a material whose signature is "a strong texture"; which texture (bark, stone, crosshatch,
   burlap, stipple...) is free and explored. Materials on the start screen: Ink, Pencil,
   Charcoal, Chalk, Dry brush, Gouache, Watercolour, Spray, Texture (today's list, decided with
   the user).
4. **Fantasy stays the tool.** The fantasy column goes wild only in the free parts (rainbow
   colour, wild scatter where the signature allows it, strange textures and modes); the
   signature is applied last, so a fantasy ink card is still ink.
5. **Become… (swap the material).** A control in the side panel lists the other materials.
   Choosing one keeps what you bred (texture, pattern, colour, spread...) and swaps only the
   signature, then shows a round of nine around the new brush. Example: a bark texture you
   love on Ink becomes Charcoal with that bark texture. It is a normal round, so Back undoes it.
6. **The material is visible.** The top bar says "Ink" (or the current material) next to the
   round, and the card label keeps describing the free parts.

## Signatures (first version, tuned by eye after building)

From the research: ink lines vary in width with pressure and stay crisp and solid; pencil and
charcoal show the paper's tooth, charcoal soft and dark, pencil hard and fine; chalk and pastel
are dry, broken and follow the stroke direction; dry brush skims the tops of the paper so the
paper shows through, with bristle streaks; gouache is opaque and matte with crisp edges;
watercolour is transparent, builds up in layers, has wet edges and granulation; spray is a
soft, scattered build-up of fine dots.

| Material | Signature (narrow bands) | Free (explored) |
|---|---|---|
| Ink | round tip, hardness 0.85-1, roughness ≤ 0.15, holes ≤ 0.1, flow and opacity ≥ 0.9, size follows pressure, no wet edges, scatter ≤ 0.1 | texture, pattern, colour, angle, roundness (tuned: no second tip, see Comments) |
| Pencil | grainy tip, small size, hardness 0.75-0.95, texture on with depth ≥ 0.5, opacity follows pressure, scatter ≤ 0.1 | texture type, colour, size jitter, angle |
| Charcoal | grainy or torn tip, hardness 0.3-0.6, roughness 0.4-0.8, texture on with depth ≥ 0.5, opacity follows pressure | texture type, colour, second tip, spread (some) |
| Chalk | torn tip, roughness 0.5-0.9, holes 0.3-0.7, texture on, angle follows direction, no wet edges | texture type, colour, spread, size |
| Dry brush | bristly tip, roundness 0.3-0.7, angle follows direction, texture on with depth ≥ 0.4, holes ≥ 0.3, no wet edges | texture type, colour, spacing, size |
| Gouache | blotchy or round tip, hardness 0.5-0.8, opacity ≥ 0.85, flow 0.5-0.85, no wet edges | texture, colour mixing, motion |
| Watercolour | blotchy tip, hardness ≤ 0.4, flow 0.2-0.45, opacity ≤ 0.85, wet edges on | texture type, colour mixing, spread |
| Spray | hardness ≤ 0.3, holes ≥ 0.6, scatter ≥ 0.8 on both axes, count ≥ 2, build-up on, flow ≤ 0.5 | colour, size jitter, texture |
| Texture | texture on, depth ≥ 0.6 | texture type (every texture), tip, colour, motion, flow |

Note: today's Gouache has wet edges on; the research says gouache is opaque, matte and crisp,
so wet edges move to Watercolour only.

## Many more textures

Today there are 16 textures (paper, watercolour paper, canvas, burlap, cardboard, tree bark,
wood grain, stone, concrete, sand, cracked earth, crosshatch, hatching, stipple, sponge,
fibre). Add 24 more, to 40, so Texture rounds and every material's free texture keep finding
new surfaces:

| Group | New textures |
|---|---|
| Paper | rough cold-press, laid paper (fine lines), wrinkled paper, handmade (fibres + flecks) |
| Fabric | linen, denim twill, felt, knit, mesh/net |
| Natural | leaf veins, grass blades, fur/hair, cork, coral/foam |
| Mineral | marble veins, granite speckle, rust/patina, terrazzo, plaster |
| Pattern | halftone dots, woodcut lines, ripples/waves, scales, honeycomb |

Each is a seamless 128 px tile (the same rule as today, so it exports into the .abr as a
pattern) with a plain name on the card label. Texture choice weights: the Texture material
and wild rounds pick from all 40; realistic cards lean to paper, fabric and mineral, fantasy
cards to pattern and natural.

## User stories

- As an artist who picked Ink, every round shows ink brushes: crisp, solid, pressure-weighted,
  with new textures, patterns and colour around them.
- As an artist, the start screen offers real tools plus one "Texture" choice, and in Texture
  every round shows different textures.
- As an artist who found a texture I love, I press Become… Charcoal and keep that texture on a
  charcoal brush.
- As an artist exploring fantasy cards, they get wild but stay the tool I picked.

## Implementation decisions

- New engine module `src/engine/material.ts`: `MATERIALS` (moved from `brush.ts`, with
  `signature`: per gene a band `[min, max]` for numbers or allowed values for choices and
  switches), `anchor(brush, materialId)` (clamps signature genes into their bands, never
  touches other genes), `become(brush, materialId)` (sets the signature to the material's
  centre values, keeps the rest).
- The brush carries its material: `brush.material` (a string, not a gene, not exported).
  Saved brushes and sessions without it get one from the closest material (best match of
  signatures) when loaded.
- `breed` and `exploreRound` take `material`; `anchor` runs on every child after mutation,
  nudges, `tame`/`craze` and before the faint-brush repair. Repair may only touch free genes
  or move signature genes inside their band, so a repaired card stays the tool.
- Steer/Work on: an aspect whose genes are all in the signature can still be worked on, but
  only inside its bands (Work on Flow on Ink varies nothing much: its tag says "New flow" only
  if something changed).
- Step by step (advanced) also anchors; its Lock settings stay.
- All bands live in the `MATERIALS` table so they can be tuned in one place.

## Testing decisions

- Unit: for every material, 30 rounds of explore (wild rounds, fantasy column, pushes, Work on
  every aspect) never leave the signature bands. `anchor` leaves free genes untouched.
  `become` keeps free genes and lands inside the new bands. Texture rounds show at least 4
  different texture types in nine cards over the first rounds. Faint-brush floor still holds.
- Old saved brushes load and get a material.
- Textures: every texture tiles seamlessly (left edge matches right, top matches bottom);
  all 40 look different from each other (pairwise image difference above a floor); building
  one tile stays under 15 ms.
- e2e: start from Ink, breed 5 rounds, every card's tip is round and hard; Become… Charcoal
  keeps the texture type of the current brush; start screen has 9 materials incl. Texture and
  no Bark/Stone/Crosshatch.
- Visual check: a test sheet (as for spec 003) with 3 rounds per material for the user to judge
  "still the tool?" by eye.

## Out of scope

- New materials (marker, oil, airbrush as separate tools): later, one table entry each.
- Real paint pickup (M4).

## Comments

- 2026-12-04, user: "way more textures the brush can choose from": added the texture
  section (16 → 40).
- 2026-12-04, grill: jump between brushes = swap the material keeping what you bred; narrow
  bands; today's material list with Texture as one; fantasy is wild but still the tool.
- Research sources: Adobe Photoshop help on textured and dual brush settings
  (helpx.adobe.com/photoshop/desktop/apply-painting-techniques/brushes-presets/textured-and-dual-brush-settings.html),
  Blick and Jackson's on gouache vs watercolour (dickblick.com, jacksonsart.com), the Met on
  watercolour and dry brush (metmuseum.org), Jackson's guides to ink and brush pens.
- 2026-12-04, built. Tuned by eye on the test sheet: Ink also has no second tip, little
  angle jitter and solid opacity (opacity off pressure, small jitter); Watercolour and
  Gouache scatter ≤ 0.15 and no second tip; Charcoal scatter ≤ 0.25, Chalk ≤ 0.4, Dry brush
  ≤ 0.3; Spray's scatter can't fade out and has no wet edges. The tile-build limit is 25 ms
  (fastest of 3; ~6-12 ms alone) so parallel tests don't flake. 83 unit tests, e2e passes.
- 2026-12-04, user: "other categories as well for textures". Added built, liquid, organic and
  cosmic, six each (64 textures, decision 0020).
