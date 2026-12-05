# Milestones

## M1: Breed and test brushes in the browser
- Goals: G1, G3 (G2 groundwork: the `.abr` file spike)
- Done when: a user can start from a material and explore whole brushes (nine varied
  designs every round, keep parts, fine-tune), or breed step by step (advanced: Tip,
  Grain, Break-up, Stroke, Motion, Colour, Flow & overlap) with picks, crosses, locks,
  and word nudges; test by drawing on cards and on a big canvas (pen or mouse); watch
  the demo animation; brushes and history persist in the browser; export PNG tip and
  grain; and a first `.abr` file (tip + spacing) opens in Photoshop or the
  Photoshop-script fallback is chosen. Spec: `docs/specs/001-breed-and-test.md`.
- Status: active. Progress (2026-12-03): everything above is built, including the history
  tree (branching snapshots). The `.abr` imports and paints in Photoshop (checked by the
  user). Left: the user's feedback on focused rounds and the history tree.

## M1.5: Brushes that work for you
- Goals: G1, G3
- Done when: every card in a round is its own experiment (its own keep rule, partner
  pairings, a tag in plain words), the first rounds vary a lot, rounds prefer lively
  brushes, cards show mixing over a colourful underpainting, and ♥ finds what is special
  about a card and explores around it; cards run from realistic (left) to fantasy
  (right). Nine cards stay under 300 ms.
  Spec: `docs/specs/003-brushes-that-work-for-you.md`.
- Status: active. Progress (2026-12-03): built (spec 003 done). Left: the user tries it
  and says whether every keep and ♥ give the "aha". 2026-12-04: spec 004 done (materials
  keep their identity, Become…, 40 textures).

## M2: Full Photoshop export
- Goals: G2
- Done when: every M1 setting exports to `.abr` (or via the Photoshop script) and a
  standard test stroke in Photoshop matches the preview within the agreed threshold,
  checked by the user in their Photoshop. Includes the "Include Tool Settings" check.
  Spec: `docs/specs/002-full-photoshop-export.md`.
- Status: active. Progress (2026-12-03): every setting is written and confirmed in
  Photoshop (modes, texture, dual, colour, fade, direction, initial direction). The preview
  matches Photoshop's thumbnails for every mode. Left: the user's side-by-side stroke check.

## M3: Procreate export
- Goals: G2
- Done when: `.brush` / `.brushset` export passes automated checks against real
  Procreate brushes and 3-5 volunteer testers confirm it on an iPad.
- Status: planned

## M4: Wet mixing
- Goals: G1, G2, G3
- Done when: a wetness scale (dry → very wet) can be bred and previewed, Oil is a material,
  and wet brushes export as Photoshop Mixer Brushes that paint like the preview (checked by
  the user). Procreate wet mix follows with M3. Spec: `docs/specs/005-wet-mixing.md`.
- Status: active. Progress (2026-12-04): spec 005 built: wetness gene and wet rendering,
  Oil material, Mixer Brush export learned from the user's preset. Left: the user checks an
  exported Oil brush in Photoshop; Procreate wet mix with M3.

## M5: Bestseller media
- Goals: G1, G2, G3
- Done when: the media that sell best on Creative Market look real in our cards: an alcohol
  Marker material and a Watercolour that granulates, blooms and bleeds, exported as close as
  Photoshop allows (preview-only effects named). Spec: `docs/specs/006-marker-and-watercolour.md`.
- Status: active. Progress (2026-12-05): spec 006 built (Marker, watercolour granulation,
  blooms, bleed). Left: the user judges the look; next bestseller media from the backlog.
  Spec 007 built: the left column is always true to the tool (grades, decision 0029).

## M6: Texture mixing
- Goals: G1, G2, G3
- Done when: the Texture material is real on the left and spacey on the right, every round
  shows new textures, and Explore breeds brushes whose texture is a merge of two textures (multiply,
  overlay, big + small, inside, morph), baked into one pattern so Photoshop gets it exactly;
  the left column only mixes the tool's own textures. Spec: `docs/specs/008-texture-mixing.md`.
- Status: done (2026-12-05): spec 008 built: real photo-scan textures, 12 dream textures,
  real left / unreal right, always-new textures, six mix modes including collage.

## M7: Every mark has texture
- Goals: G1, G2, G3
- Done when: every material has a realistic paper response by default (not only the Texture
  material): dry media catch the tooth by pressure with fine, two-tone specks that stay fixed
  to the paper; wet media pool, edge or stay flat as the real medium does; and the response
  exports as Photoshop texture settings. Dry media first: `docs/specs/009-every-mark-has-texture.md`.
- Status: active (2026-12-05): spec 009 done: Pencil, Charcoal and Chalk catch the paper tooth
  by pressure. Next tickets: ink and marker, watercolour, gouache and oil, spray.
