Status: done
Blocked by: None

# 01: .abr file spike

Milestone: M1. Goals: G2.

Write a minimal Photoshop brush file from a tip bitmap + diameter + spacing in three routes (ABR v6 with descriptor, ABR v2 tip-only, Photoshop script fallback) so the user can try them in Photoshop.

- [x] writer + reader round-trip test
- [x] sample files for the user in `samples/`
- [x] user result recorded under Comments; working route chosen

## Comments

- 2026-12-03: Writer mirrors a real Photoshop v6.2 file (Krita test data `brushes_by_mar_ka_d338ela.abr`): same sample header, 56-channel VMAL with only the last channel written, empty `patt`, `desc` with brushPreset key order copied. Our reader parses the real file (36 presets) and the independent Python dumper parses ours. Routes changed: v6.2 first; the fallback is the PNG tip + Define Brush Preset (also offered in the app) instead of a v2 file or a script. Waiting for the user to open `samples/dynamic-brush-test.abr` in Photoshop.
- Unknown until a Photoshop export is studied: texture, colour dynamics and dual brush keys (written as off); control index mapping (`bVTy`) for initial direction/direction; meaning of preset-level `Spcn` next to `useScatter`.

- 2026-12-03: The user imported `samples/dynamic-brush-test.abr` in Photoshop: all 7 brushes
  loaded and painted as expected (screenshot of one stroke per brush). Route chosen:
  native `.abr` v6.2; the PNG / script fallback is not needed. Texture, dual brush and
  colour dynamics keys remain for M2 (waiting for a reference brush from the user).
- 2026-12-03: Pen test by the user: pressure drives size and opacity on every brush that uses
  it (Spray stays even, as designed). Confirms the control index for pen pressure (`bVTy` 2).
  Fade, tilt and direction indices are still unverified.
