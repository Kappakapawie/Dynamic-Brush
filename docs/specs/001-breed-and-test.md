Status: in-progress
Blocked by: None

# 001: Breed and test brushes in the browser

Milestone: M1. Goals: G1, G3 (G2 groundwork via the `.abr` spike).

## Problem Statement

Artists want brushes that feel like theirs, but Photoshop's Brush Settings panel asks them
to understand ~70 technical settings (spacing, jitter controls, texture modes, dual brush)
before they get anything good. Most people never get past downloading other people's
brushes. They know what they like when they see it, not which numbers produce it.

## Solution

A browser app where the user breeds brushes. Nine strokes appear; the user picks the ones
they like, and the app breeds nine new ones from them, one step (group of settings) at a
time. The user can draw with any candidate to test it, watch a demo animation of how it
paints and blends, and export the result for Photoshop. Every bred brush is made only of
settings Photoshop's brush engine has, so export is faithful by construction.

## User Stories

1. As a newcomer, I want to start from a material (ink, charcoal, chalk, dry brush, gouache, spray, pencil), so that my first nine brushes are already in the right family.
2. As a user, I want to see nine variations as real strokes, so that I judge how a brush paints rather than what its tip looks like.
3. As a user, I want to click one card to breed nine refinements of it, so that I can zero in on something I like.
4. As a user, I want to pick two or three cards and cross them, so that I can combine qualities from different brushes.
5. As a user, I want breeding in steps (Tip, Grain, Break-up, Stroke, Motion, Colour, Flow & overlap), so that each round changes one understandable aspect of the brush.
6. As a user, I want to stay in a step as long as I like, so that there is no round limit.
7. As a user, I want to move to the next step, so that I refine the next aspect while keeping what I chose.
8. As a user, I want to jump back to any earlier step, so that I can rework it without losing later choices.
9. As a user, I want to skip steps, so that I can go straight to the part I care about.
10. As a user, I want to say I'm done at any step, so that the brush keeps defaults for the steps I skipped.
11. As a user, I want to lock a trait (e.g. keep this grain, vary the scatter), so that I control breeding without sliders.
12. As a user, I want changes to become smaller as I keep refining, so that I can fine-tune.
13. As a user, I want an Explore button, so that I can get wild variations again when I'm stuck.
14. As a user, I want word nudges (rougher, softer, wetter, drier, more broken, finer grain, more scattered, tighter), so that I can steer in a direction I can name.
15. As a user, I want each card's stroke to cross a colour test strip in my two colours, so that I see how the brush blends and overlaps.
16. As a user, I want to choose the two colours (like Photoshop's foreground and background), so that the preview matches my palette.
17. As a user, I want a "plain" toggle for single-colour previews, so that I can judge shape without colour.
18. As a user, I want to drag on any card to draw with that brush, so that I can test it immediately.
19. As a user, I want a click (no drag) to pick a card, so that drawing and picking never conflict.
20. As a user, I want my scribble to replay on all nine cards, so that I compare brushes on the marks I actually make.
21. As a user, I want my scribble to stay across rounds, with Clear and "Default stroke" buttons, so that I control what I compare on.
22. As a pen-tablet user, I want real pressure and tilt, so that the preview behaves like Photoshop with my tablet.
23. As a mouse user, I want simulated pressure from speed (switchable off), so that I still see pressure behaviour.
24. As a user, I want to open one brush on a big canvas with size and paper colour, so that I can test it at real scale before exporting.
25. As a user, I want a demo animation that draws the stroke live, so that I see how the brush builds, blends and reacts.
26. As a user, I want the demo to play on hover or a ▶ button on a card, and automatically on the big canvas with Replay and speed, so that it is there when I want it but doesn't distract.
27. As a user, I want the demo to match the step (exaggerated pressure in Motion, both colours in Colour, stacked strokes in Flow & overlap), so that I see what that step changes.
28. As a user, I want a Play all button, so that I can watch all nine at once when I choose.
29. As a user, I want my brushes, their step and history saved automatically in the browser, so that I can stop and continue days later.
30. As a user, I want a "My brushes" list, so that I can pick up any brush again.
31. As a user, I want a history tree of every round, so that I can go back to any earlier candidate and branch from it.
32. As a user, I want to export the tip and grain as PNG files, so that I can define them in Photoshop today.
33. As a user, I want to export a `.abr` brush file, so that the brush loads in Photoshop with its settings.
34. As a touch user, I want taps to pick and ▶ to play, so that the app works on a tablet without hover.
35. As a user, I want the next nine strokes to appear almost instantly after a pick, so that breeding feels like discovery.

## Implementation Decisions

- **Genome (`Brush`)**: plain data grouped by step. Each gene has a range, default and
  type (number, bool, enum). Steps and their genes:
  - Tip: tip recipe (seeded procedural texture tip: base form blob/ellipse/torn/hairy/
    grainy, edge roughness, porosity, noise scale, seed), hardness, angle, roundness,
    flipX, flipY, size.
  - Grain: enabled, pattern recipe (paper/canvas/sponge/concrete/fibre noise, scale,
    seed), invert, brightness, contrast, textureEachTip, mode (Multiply, Subtract,
    Darken, Overlay, Color Dodge, Color Burn, Linear Burn, Hard Mix, Height, Linear
    Height), depth, minDepth, depthJitter, noise toggle.
  - Break-up (dual brush): enabled, second tip recipe, mode, size, spacing, scatter,
    bothAxes, count.
  - Stroke: spacing, size/angle/roundness jitter with minimums, flip jitters, scatter,
    bothAxes, count, countJitter.
  - Motion: control source per jitter (off, fade, pressure, tilt, direction, initial
    direction), fade length, tilt scale, smoothing, build-up.
  - Colour: fg/bg jitter, hue, saturation, brightness jitter, purity, apply per tip.
  - Flow & overlap: opacity, flow, opacity jitter, flow jitter, wet edges, blend mode.
- **Engine** is CPU-only TypeScript (decision 0006): `planStroke` (path → dabs) and
  `renderStroke` (dabs → pixels) are separate so planning is testable without pixels.
- **Determinism**: all randomness flows from seeds; a candidate = brush + seed.
- **Breeding**: only unlocked genes of the current step change. Mutation strength decays
  per round in a step; Explore resets it. Crossover is per gene.
- **Pressure**: path points carry pressure and tilt; mouse paths get pressure from speed.
- **`.abr` spike**: write version 6 sampled-tip files (tip bitmap + descriptor with
  diameter and spacing) plus a version 2 tip-only file and a Photoshop-script fallback,
  for the user to try in Photoshop. The working route becomes M2's base.
- **Persistence**: IndexedDB with a JSON shape for brushes and the history tree.

## Testing Decisions

- Good tests check behaviour through module interfaces with values from independent
  sources (hand-worked examples, structural facts), never by recomputing the code's math.
- Seams under test:
  1. `planStroke`: spacing gives the right dab count on a straight path; pressure
     control changes sizes; fade ends at the minimum; direction control follows the
     path; same seed → same dabs.
  2. `renderStroke` / tip / grain: masks are in range and deterministic; a hard round
     tip paints a solid line; texture depth 0 equals no texture; opacity caps alpha
     without build-up.
  3. `breed`: only current-step unlocked genes change; values stay in range; locks hold;
     crossover children take genes from parents; same seed → same children.
  4. `writeAbr`: our reader parses what the writer wrote (structure, sizes, bitmap
     bytes); final check is the user opening it in Photoshop.
  5. Browser (Playwright): the app loads with nine cards; clicking a card breeds nine
     new ones; dragging on a card draws and replays on the others; no console errors.
- Prior art: none (new repo).

## Out of Scope

Procreate/Clip Studio/Krita export, wet mixing, bristle/erodible/airbrush tips, picture
stamp brushes, photo or text-prompt starting points, speed/time dynamics, accounts or
cloud storage, full `.abr` export of every setting (M2).

## Further Notes

Market claims from the origin chat are unverified. `.abr` has no public spec; references
are community readers (GIMP, Krita, jlai/brush-viewer).

## Comments
