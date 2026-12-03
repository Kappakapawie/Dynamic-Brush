# Session log

Newest at the top. Each entry: date, done, next, blockers, spec status.

## 2026-12-03

- **Done:** Bootstrap (skills, docs). Grill and spec 001 (breed and test) with tickets.
  Engine in TypeScript: procedural tips and grain, Photoshop stroke model (spacing,
  shape dynamics, scattering, texture modes, dual brush, colour dynamics, transfer,
  wet edges, build-up), breeding with locks, crosses, Explore and nudges, `.abr` v6.2
  writer and reader (checked against a real Photoshop file). Svelte UI: materials,
  7 steps, nine cards, draw to test, demo animation, big canvas, export, autosave and
  saved brushes. 29 unit tests, one browser e2e run. Nine cards draw in ~175 ms in
  headless Chromium. Private preview published as an artifact.
- **Next:** The user opens `samples/dynamic-brush-test.abr` and an app export in
  Photoshop (ticket 01). The user exports a reference brush with Texture, Color
  Dynamics and Dual Brush on, so M2 can learn those keys. Then: history tree, demo
  polish, texture mode calibration.
- **Blockers:** Photoshop acceptance of the `.abr` is unverified (needs the user).
- **Spec status:** 001 in progress. Tickets 02 and 04 done; 01, 03 and 05-09 in progress.
