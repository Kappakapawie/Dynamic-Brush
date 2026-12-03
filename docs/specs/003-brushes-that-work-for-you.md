Status: done
Blocked by: None

# 003: Brushes that work for you

Milestone: M1.5. Goals: G1 (a newcomer gets a brush they keep), G3 (speed: nine cards
stay under 300 ms in the browser, target 150 ms).

## Problem Statement

The user found that the most interesting brushes appear when some parts are kept and the
rest changes: keeping Colour while Flow changed produced strokes that layer and mix with
the paint underneath, "almost art itself". That is what the tool is for: brushes that are
interesting to use and do some of the work for the artist, instead of the artist tuning
every setting. Today only Colour reliably gives that result; the other keeps, and the
first rounds, mostly give "a different brush", not "a more alive brush". And when the
user loves one card, there is no way to say "more of what makes THIS one special".

## Solution

1. **Every card is its own experiment.** Each card in a round gets its own keep rule
   (the app plays with the locks the user discovered) and a tag that says it in plain
   words: "Your colour, new everything else", "Same shape and motion, new texture",
   "All new". Parts the user keeps stay kept on every card.
2. **Partner pairings.** When a card keeps a part, it mostly changes the parts that bring
   that part to life:

   | Card keeps | Mostly changes | Why |
   |---|---|---|
   | Colour | Flow (transparency, wet edges, blend) | colour shows in the overlaps |
   | Shape | Texture, Motion | one tip, new surface or movement |
   | Texture | Shape, texture mode | how the texture bites in |
   | Motion | Colour, scatter | rhythm plus colour shifts |
   | Flow | Colour, Shape | layering shows when colour and shape vary |

3. **The first rounds vary a lot.** Rounds 1-3 from a material are mostly wild: new tip
   forms and textures, colour and mixing switched on and off, so the user sees the whole
   range. Later rounds keep one close card and some wild ones (no narrowing on its own).
4. **Alive brushes are preferred.** Among candidates for a card, the app prefers ones
   that look rich (layering, colour variety, visible overlap: a "liveliness" score on the
   tiny look render) while still looking different from the other cards. A toggle turns
   the preference off.
5. **Cards show how a brush mixes.** Keep today's test strips: the user's favourite
   round (Keep Colour + Flow, round 35) glazes over them beautifully. The colourful
   underpainting from the test sheet is an extra option, not a replacement.
6. **♥ Heart: find what's special.** Hearting a card runs an ablation: each aspect
   (Shape, Texture, Motion, Colour, Flow) is set back, one at a time, to the parent's
   version and the tiny look is compared; the aspects whose loss changes the look most
   are "what's special". A line shows "♥ Seems special: wet edges, bark texture" with
   chips the user can toggle to correct it. While a heart is active, those aspects are
   kept (or only fine-varied on the close card) and everything else explores. The heart
   is stored in the history snapshot and can be removed.

## User stories

- As an artist, each of the nine cards tries something different, and its tag tells me
  what, so I learn what each part does without reading settings.
- As a newcomer, the first rounds show me very different kinds of brush.
- As an artist who loves one card, I tap ♥ and the next rounds keep what makes it special
  and explore around it; I can see and correct what the app thinks is special.
- As an artist, I see on each card how the brush layers over colour that is already there.

## Implementation decisions

- `exploreRound` gets a per-card plan of `{ keep: AspectId[], vary: StepId[], strength }`
  built from a round number, the user's keeps, the heart, and the partner table.
- Liveliness score: computed on the existing look render (colour variance + value range
  of painted pixels + overlap with the underpainting); combined with look distance.
- Ablation uses draft looks (~7 renders, ~10 ms each budget).
- The round number (for "first rounds vary a lot") is the depth in the history tree.
- All numbers (partner weights, how many wild rounds, score weights) live in one table in
  `evolve.ts` so they can be tuned after the test sheet.

## Testing decisions

- Unit tests: kept parts never change; every card's tag matches what changed; the heart
  ablation finds the aspect that was deliberately made different in a fixture; early
  rounds differ more than later ones (gene distance).
- Test sheet (`tools/explore-sheet.ts`): rows of nine cards, current vs proposed, per
  keep and with a heart, for the user to judge by eye before the app changes.
- e2e: heart a card, see the "seems special" line, breed, history tree keeps the heart.
- Speed: nine cards ≤ 300 ms in the e2e, a round including ablation ≤ 1 s.

## Out of scope

- Real paint pickup from the canvas (Photoshop Mixer Brush, Procreate wet mixing: M4).
- Per-combination partners (two kept parts get their own rule) unless the sheet shows a need.

## Comments

- 2026-12-03, user, on the test sheet: "these feel very different from what i expected
  and artistic - so it gave me the 'aha' and excitement i'm looking for". Shared a round
  they "really really like" (keep Colour + Flow): bold strokes that fill the card,
  transparent red and black glazing over the strips, wet edges, one palette with very
  different forms. Taken from it: keep the strips; Colour + Flow together is a strong
  "style" keep (one palette and mixing, new forms), so the partner table also treats
  that pair as a unit; liveliness must not favour thin or small strokes.

- 2026-12-03, built: per-card experiments with `PARTNER_TABLE` (plus "style" = colour +
  flow), `WILD_ROUNDS` 3 with `spice`, `liveliness` + "Lively" toggle, ♥ via `findSpecial`
  with correctable chips and the heart in history snapshots, faint-brush floor and repair.
  Not built: the underpainting option (the user preferred the strips; in the backlog).
  53 unit tests, e2e covers ♥.

