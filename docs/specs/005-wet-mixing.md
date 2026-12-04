Status: done
Blocked by: None

# 005: Wet mixing (paint that blends like oil)

Milestone: M4 (Wet mixing). Goals: G1 (brushes that feel like real paint are ones people
keep), G2 (the exported brush must paint the same way in Photoshop), G3 (nine cards stay
under 300 ms with mixing on).

## Problem Statement

Every brush today paints on top of what is there. Its strokes never blend with the paint
underneath the way oil paint does. The user wants strokes that mix with the colours under them,
from very wet (blends easily) to dry (just paints over).

## Solution

1. **One wetness scale.** A brush setting `wetness` from 0 to 1, decided with the user on the
   demo (https://claude.ai/artifact/SrTGTfXSET4qWYUFULsQUC):

   | Wetness | Name | What it does |
   |---|---|---|
   | 0 | Dry | Paints over, as today. No mixing |
   | ~0.35 | Firm | Picks up a little colour; edges and bristle marks stay |
   | ~0.7 | Wet | Smears the paint underneath along with it; colours mix |
   | 1 | Very wet (runny) | Blends straight into the colours under it; soft edges |

   Everything happens while the brush moves. Nothing flows or drips after the stroke.
2. **How it works per dab** (as in the demo): the brush holds a paint load that picks up the
   colour under it (pick-up rises with wetness). Each dab mixes that load with paint dragged
   from a little way back along the stroke (smear rises with wetness). Very wet paint also
   melts into the colour right under it. Edges soften and bristle marks fade as wetness rises.
3. **New material: Oil.** Added to the start screen. Its signature: wetness 0.35-1, a bristly or
   blotchy tip, opacity ≥ 0.85, no wet edges. Its texture is free and explored (canvas leaning).
   Gouache may explore wetness 0-0.5 and Watercolour 0-0.8. Ink, Pencil, Charcoal, Chalk,
   Dry brush, Spray and Texture stay at wetness 0 (their signatures pin it). This was decided
   with the user.
4. **Steer and pushes.** Wetness belongs to the Flow part (Keep / Work on). The existing
   Wetter / Drier pushes also move wetness, inside the material's band.
5. **The cards show it.** Cards already paint over coloured stripes and a second stroke, so
   mixing shows at once. The card label says "wet", "very wet" and so on. The big canvas mixes
   with what you painted before, so going over a spot twice mixes the layers.
6. **Photoshop export: the Mixer Brush.** A brush with wetness > 0 exports as a Photoshop
   Mixer Brush preset. Photoshop's own named combinations give the mapping: Dry (Wet 0, Load
   50, Mix 0), Moist (Wet 10, Load 50, Mix 50), Wet (Wet 50, Load 50, Mix 50), Very Wet (Wet 100,
   Load 50, Mix 100). Settings in between are interpolated, with "Load the brush after each
   stroke" on and "Clean the brush" on. How Photoshop stores these is learned from a reference
   file (ticket 01). Brushes with wetness 0 export exactly as today.

## Tickets

1. **Reference file (needs the user).** The user saves one Mixer Brush preset in Photoshop
   (Brush Presets panel, New Brush Preset with "Include Tool Settings" on; Wet 50 / Load 50 /
   Mix 50; any tip) and exports it as `.abr`. We read it with our `.abr` reader to find the keys.
   If Photoshop does not keep Mixer settings in a brush preset, export a tool preset (`.tpl`)
   instead, and log that as a decision.
2. **Engine: wet rendering.** Add the `wetness` gene. Add a wet render path in `raster` that
   composites dab by dab onto the canvas (pick-up, smear, melt), used when wetness > 0; the
   dry path is unchanged. Exactly 0 must render bit for bit as today.
3. **Material and breeding.** Add Oil; pin wetness in the other signatures; add wetness to
   the Flow part and to the Wetter/Drier pushes; card labels.
4. **Export.** Write the Mixer Brush keys learned in ticket 01, and read them back in the
   round-trip test.
5. **Docs.** DESIGN (wet rendering), DECISIONS, MILESTONES (M4 now targets Photoshop first,
   Procreate later).

## Testing decisions

- Unit: wetness 0 renders exactly like today (pixel-equal). A wet stroke over a red stripe
  picks up red: the stroke's colour past the stripe moves toward red, more with higher
  wetness (monotonic over 0, 0.35, 0.7, 1). Dry covers the stripe; very wet leaves a mix.
- Unit: Oil rounds stay in Oil's band (the spec 004 test covers it once Oil is in
  `MATERIALS`). Ink and the other dry materials never get wetness > 0.
- Speed: nine Oil cards stay under 300 ms (`look` uses the draft path).
- Export: wetness maps to Photoshop's Wet/Load/Mix as in the table, and a round trip through
  our reader returns the same values. The user checks one exported Oil brush in Photoshop.
- e2e: Oil is on the start screen; an Oil card's stroke past the red stripe is redder than a
  Dry card's.

## Out of scope

- Paint that flows or drips after the stroke (decided with the user: a brush only acts while
  it moves).
- Thick paint / impasto ridges, and a brush that runs out of paint (Load as its own control):
  possible later as separate settings.
- Procreate wet mix (M3).

## Comments

- 2026-12-04, grill: the user wants strokes to mix "like you mix oil paints". They chose one
  wetness scale (runny = blends easily, dry = overpaints) after trying a throwaway demo; drips
  were dropped. Oil is a new material, and Gouache and Watercolour get some wetness. Photoshop
  export goes through the Mixer Brush, learned from the user's reference file.
- 2026-12-04, built: ticket 01 resolved with the user's `WetMixerBrush.abr` (kept as
  `tests/fixtures/WetMixerBrush.abr`): Photoshop keeps the Mixer settings in the brush
  preset's tool options (`MixB`: wetness, dryness = Load, mix, autoFill, autoClean,
  loadSolidColorOnly, sampleAllLayers), so no .tpl. Moist is written as Load 50 (the
  reference and Photoshop's panel keep Load at 50). Tickets 02-05 done; `tests/wet.test.ts`
  covers the testing decisions, the e2e checks Oil on the start screen and wet labels.
  Still open: the user checks one exported Oil brush in Photoshop.
