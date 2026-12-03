# Dynamic Brush

**Photoshop lets you configure brushes. Dynamic Brush lets you discover them.**

A browser app for making painting brushes without knowing how brushes work. Instead of
tuning ~70 sliders, you breed brushes: you see nine strokes, pick the ones you like, and
the app breeds the next nine from them. You keep going until a brush feels right, then
export it to your painting app.

The idea came out of a conversation about Photoshop's Brush Settings panel; see
`docs/origin-chat.md`. Its market claims are unverified (some tools it named don't exist).

## Who it is for

- Artists who want a brush that is *theirs* without learning Brush Settings.
- Later: brush sellers who make packs for several apps at once.

## How it works

1. **Start** from a material (ink, charcoal, chalk, dry brush, gouache, spray, pencil).
2. **Nine stroke cards** show nine variations, painted as real strokes across a colour
   test strip, so you judge *strokes*, not tips.
3. **Pick** one card to refine it, or two or three to cross them. Lock traits you want to
   keep ("keep this grain, vary the scatter"), press **Explore** for wilder changes, or
   nudge with words (*rougher, softer, wetter, more broken, finer grain*).
4. **Draw to test.** Drag on any card to draw with that brush; your scribble is replayed
   on all nine cards. Open one brush on a big canvas to try it at real size. Pen
   pressure and tilt work; with a mouse, pressure is simulated from speed.
5. **Watch it work.** A demo animation draws the stroke live, pressure rising and
   falling, crossing colours and overlapping a second stroke.
6. **Steps.** Evolution goes in steps, each changing one group of settings while
   earlier steps stay fixed: Tip, Grain, Break-up, Stroke, Motion, Colour,
   Flow & overlap. Stay in a step as long as you like, move on, jump back, or stop
   at any step. There is no round limit: when you are done, you are done.
7. **Export** for Photoshop (PNG tip/grain now, `.abr` brush file in progress), later
   Procreate, Clip Studio and Krita. Brushes and their history save themselves in the
   browser.

Everything you breed must be rebuildable in the target app: the brush is made only of
settings Photoshop's brush engine has (and later the ones Procreate shares).

## Status

Early development. See `docs/MILESTONES.md` and `docs/specs/`.

## Run it

```
npm install
npm run dev
```

Tests: `npm test` (engine, Vitest) and `npm run test:e2e` (browser, Playwright).

## Try it without installing

Download `release/dynamic-brush.html` (on GitHub: open the file, then the download button) and
double-click it. It is the whole app in one file. Rebuild it with `npm run single`.
