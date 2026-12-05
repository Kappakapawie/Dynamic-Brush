Status: done
Blocked by: None

# 006: Alcohol markers and a richer watercolour

Milestone: M5 (Bestseller media). Goals: G1 (a newcomer gets a brush they keep: real-media
looks are what people buy), G2 (export stays as close as Photoshop allows), G3 (nine cards
stay fast).

## Problem Statement

The two best-selling Procreate packs on Creative Market are a realistic watercolour set
(Lisa Glanz, AquaReal) and a realistic alcohol marker set (Katsia Liat, Marker Studio).
People buy them because they look like the real medium with no effort. Our Watercolour is a
soft splotch with wet edges and a grain; it does not granulate, bloom or bleed like real
watercolour. We have no marker at all.

## Solution

1. **New material: Marker (alcohol marker).** On the start screen next to Watercolour.
   What makes a real alcohol marker:
   - transparent, even colour inside one stroke (no build-up while the nib moves);
   - darker where strokes overlap (each layer multiplies: opacity 0.45-0.8, multiply,
     which already turns to screen on dark paper);
   - a hard, constant-width nib: chisel (flat, fixed angle) or bullet (round); size does
     not follow pressure;
   - ink pools darker where the nib starts and stops;
   - a slight bleed into the paper at the edge.
   Signature: round tip, hardness 0.8-1, roundness 0.25-1, angle fixed, flow 0.9-1,
   opacity 0.45-0.8, no scatter, no break-up, no colour variation, wetness 0, pooling
   0.3-1, bleed 0-0.3, grain off or light. Its colour, nib shape and paper tooth explore.
2. **Watercolour gets three real effects** (all new settings, all 0 by default):
   - **Granulation** (Grain part): pigment settles into the dips of the paper, so the wash
     is speckled where the paper is low, more in thin areas than dense ones.
   - **Blooms** (Flow part): a few cauliflower-shaped pale spots with darker rims inside the
     wash, where water ran back into drying paint. Placed from the stroke itself, so the
     same stroke always blooms the same way.
   - **Bleed** (Flow part): edges feather outward unevenly into the paper, and the pigment
     gathers a bit darker at the rim.
   Watercolour's signature gets granulation 0.2-1, blooms 0-0.8, bleed 0.2-1, and its start
   brush uses mid values. Marker uses bleed (small) and **pooling** (Flow part, new).
   Every other material pins all four at 0.
3. **Settings at 0 render exactly as today**, so every existing brush and saved brush looks
   the same.
4. **Card labels** say it in words: "granulating", "blooms", "bleeding edges", "ink pools at
   the ends", and Marker cards read "marker".
5. **Export: closest Photoshop settings.** Photoshop brushes cannot store blooms, bleed or
   pooling. Export writes the nearest settings: granulation becomes the paper texture
   (texture on, watercolour paper, depth from granulation), bleed above 0.3 turns on wet
   edges. The export panel lists the effects that are preview only for that brush, so
   nobody is surprised.

## Tickets

1. **Engine: the four settings.** Genes `granulation` (grain), `blooms`, `bleed`, `pooling`
   (flow), appended last. Implement them in `StrokeBuffer.compositeOnto` (granulation, bleed,
   blooms work on the finished stroke's alpha; pooling weights the first and last dabs).
   Pixel-equal at 0.
2. **Materials.** Marker material; Watercolour signature and start brush; pin the four at 0
   for the others; `describe()` words.
3. **Export.** Map granulation and bleed to the closest Photoshop settings; list
   preview-only effects in the export panel.
4. **Docs.** DESIGN, DECISIONS, MILESTONES (M5), SESSION_LOG.

## Testing decisions

- Unit: all four at 0 render pixel-equal to today (also for a brush saved without them).
- Unit: granulation makes the wash vary more over rough paper than without; blooms make
  pale spots with darker rims inside the stroke (and the same stroke blooms identically
  twice); bleed widens the painted area beyond the dry stroke; pooling makes the ends
  darker than the middle.
- Unit: Marker: two crossing strokes are darker where they overlap; a single stroke's middle
  is even (low variation); Marker rounds stay in its band; other materials keep the four at 0.
- Export: granulation and bleed round-trip to texture and wet edges; the preview-only list
  names blooms/pooling.
- Speed: nine Watercolour cards and nine Marker cards each stay under 300 ms (the existing
  Node test bound).
- e2e: Marker is on the start screen; a Watercolour round shows its new labels.

## Out of scope

- Watercolour paper backgrounds and stamp brushes (AquaReal ships both; backlog).
- A colourless blender marker (that is wet mixing territory; later on the wetness scale).
- Procreate export of these effects (M3).

## Comments

- 2026-12-05, built: approved as written. Tickets 01-04 done; `tests/media.test.ts` covers the
  testing decisions, the e2e checks Marker on the start screen and the Watercolour/Marker
  labels. Bled pixels take the stroke's average colour (a per-pixel colour blur was 4x the
  cost on the big canvas); live drawing with all effects is as fast as plain watercolour.
