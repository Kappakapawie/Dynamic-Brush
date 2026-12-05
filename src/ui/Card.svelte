<script lang="ts">
  import { SCRIBBLE } from './scribble'
  import type { Brush } from '../engine/brush'
  import { cardLabel } from '../engine/material'
  import { type Path, type PathPoint, simulatePressure } from '../engine/path'
  import { copyCanvas, StrokeBuffer, type Canvas } from '../engine/raster'
  import { planDual, planStroke } from '../engine/stroke'
  import { demoPlayer, previewScale, renderScene, type SceneOptions } from './scene'
  import { blit } from './util'
  import { LABEL_HINT, tagHint } from './hints'
  import { untrack } from 'svelte'

  type Props = {
    brush: Brush
    seed: number
    scene: Omit<SceneOptions, 'w' | 'h'>
    index: number
    /** What this card changed, in plain words (Explore). */
    tag?: string
    current?: boolean
    selected?: boolean
    simulate: boolean
    playToken?: number
    onpick: () => void
    ontoggle: () => void
    onscribble: (p: Path, capped: boolean) => void
    onexpand: () => void
    /** ♥: "I really like this one, find what is special about it". */
    onheart?: () => void
    onrendered?: (ms: number) => void
  }
  let { brush, seed, scene, index, tag, current = false, selected = false, simulate, playToken = 0, onpick, ontoggle, onscribble, onexpand, onheart, onrendered }: Props = $props()

  let el: HTMLCanvasElement
  let wrap: HTMLDivElement
  let size = $state({ w: 300, h: 190 })
  let last: Canvas | null = null
  let playing = $state(false)
  let raf = 0

  const opts = (): SceneOptions => ({ ...scene, w: size.w, h: size.h })

  function render() {
    if (!el) return
    const t0 = performance.now()
    last = renderScene(brush, seed, opts())
    blit(el, last)
    onrendered?.(performance.now() - t0)
  }

  $effect(() => {
    // re-render whenever inputs change
    void brush; void seed; void scene; void size.w
    untrack(() => {
      stopDemo()
      render()
    })
  })

  $effect(() => {
    const ro = new ResizeObserver(() => {
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      const w = Math.round(wrap.clientWidth * dpr)
      const h = Math.round(w * 0.62)
      if (w > 0 && (w !== size.w || h !== size.h)) size = { w, h }
    })
    ro.observe(wrap)
    return () => ro.disconnect()
  })

  // demo animation ------------------------------------------------------------------
  $effect(() => () => { if (raf) cancelAnimationFrame(raf) })
  function play() {
    stopDemo()
    const player = demoPlayer(brush, seed, opts())
    const dur = Math.min(2600, 700 + player.total * 4)
    const start = performance.now()
    playing = true
    const tick = () => {
      const t = (performance.now() - start) / dur
      blit(el, player.frame(t))
      if (t < 1) raf = requestAnimationFrame(tick)
      else playing = false
    }
    raf = requestAnimationFrame(tick)
  }
  function stopDemo() {
    if (raf) cancelAnimationFrame(raf)
    raf = 0
    if (playing && last) blit(el, last)
    playing = false
  }
  $effect(() => {
    if (playToken > 0) untrack(play)
  })

  let hoverTimer = 0
  function hoverStart(e: PointerEvent) {
    if (e.pointerType !== 'mouse') return
    clearTimeout(hoverTimer)
    hoverTimer = window.setTimeout(play, 450)
  }
  function hoverEnd() {
    clearTimeout(hoverTimer)
    stopDemo()
  }

  // draw to test --------------------------------------------------------------------
  let down = false
  let drawing = false
  let pts: PathPoint[] = []
  let buf: StrokeBuffer | null = null
  let t0 = 0
  let lineLen = 0
  let capped = false

  function pos(e: PointerEvent): PathPoint {
    const r = el.getBoundingClientRect()
    const x = ((e.clientX - r.left) / r.width) * size.w
    const y = ((e.clientY - r.top) / r.height) * size.h
    const pen = e.pointerType === 'pen'
    return { x, y, p: pen ? Math.max(0.02, e.pressure) : 1, tx: pen ? (e.tiltX || 0) / 90 : 0, ty: pen ? (e.tiltY || 0) / 90 : 0, t: (e.timeStamp - t0) / 1000 }
  }
  function currentPath(): Path {
    const raw: Path = { points: pts, hasTilt: pts.some((q) => q.tx !== 0 || q.ty !== 0) }
    return simulate && !penUsed ? simulatePressure(raw) : raw
  }
  let penUsed = false

  function onDown(e: PointerEvent) {
    if (e.button !== 0 && e.pointerType === 'mouse') return
    hoverEnd()
    down = true
    drawing = false
    t0 = e.timeStamp
    penUsed = e.pointerType === 'pen'
    pts = [pos(e)]
    lineLen = 0
    capped = false
    if (e.pointerType !== 'touch') el.setPointerCapture(e.pointerId)
  }
  function onMove(e: PointerEvent) {
    if (!down) return
    const evs = e.getCoalescedEvents?.() ?? [e]
    for (const ev of evs) {
      // skip points that hardly moved, and stop the line at its maximum length
      const q = pos(ev), prev = pts[pts.length - 1]
      const step = Math.hypot(q.x - prev.x, q.y - prev.y) / size.w
      if (step < SCRIBBLE.MIN_STEP) continue
      pts.push(q)
      lineLen += step
      if (lineLen >= SCRIBBLE.MAX_LINE || pts.length >= SCRIBBLE.MAX_POINTS) { capped = true; break }
    }
    if (!drawing) {
      const d = Math.hypot(pts[pts.length - 1].x - pts[0].x, pts[pts.length - 1].y - pts[0].y)
      if (d < 6 * (size.w / el.clientWidth) || e.pointerType === 'touch') return
      drawing = true
      const scale = previewScale(brush, size.h)
      buf = new StrokeBuffer(size.w, size.h, brush, { fg: scene.fg, bg: scene.bg, scale, under: last!, paper: scene.paper })
    }
    const path = currentPath()
    const scale = previewScale(brush, size.h)
    const dabs = planStroke(brush, path, seed, scale)
    if (dabs.length > buf!.stamped) {
      buf!.addDual(planDual(brush, path, seed, scale))
      buf!.add(dabs.slice(buf!.stamped))
    }
    const out = copyCanvas(last!)
    buf!.compositeOnto(out)
    blit(el, out)
    if (capped) onUp() // the line is full: finish it here, even while the button is still down
  }
  function onUp() {
    if (!down) return
    down = false
    if (drawing) {
      const path = currentPath()
      onscribble({ hasTilt: path.hasTilt, points: path.points.map((q) => ({ ...q, x: q.x / size.w, y: q.y / size.h })) }, capped)
    } else onpick()
    drawing = false
    buf = null
  }
</script>

<div
  class="card"
  class:current
  class:selected
  bind:this={wrap}
  role="group"
  aria-label={`Brush ${index + 1}`}
  data-testid="card"
  onpointerenter={hoverStart}
  onpointerleave={hoverEnd}
>
  <canvas
    bind:this={el}
    onpointerdown={onDown}
    onpointermove={onMove}
    onpointerup={onUp}
    onpointercancel={() => { down = false; drawing = false; render() }}
    title="Click to breed from this brush · drag to draw with it"
  ></canvas>
  {#if current}<span class="badge" title={tagHint(tag, true)}>Your brush</span>{:else if tag}<span class="badge tag" title={tagHint(tag, false)}>{tag}</span>{/if}
  <span class="label" title={LABEL_HINT}>{cardLabel(brush)}</span>
  <div class="tools">
    {#if onheart}<button class="icon heart" title="I love this one: find what makes it special and explore around that" aria-label="Heart" onclick={onheart}>♥</button>{/if}
    <button class="icon" title="Play the demo" aria-label="Play demo" onclick={play}>▶</button>
    <button class="icon" class:on={selected} title="Add to cross (pick 2-3, then Cross)" aria-label="Select for crossing" onclick={ontoggle}>＋</button>
    <button class="icon" title="Open on the big canvas" aria-label="Open big canvas" onclick={onexpand}>⤢</button>
  </div>
</div>

<style>
  .card {
    position: relative;
    border-radius: 10px;
    overflow: hidden;
    background: var(--card);
    box-shadow: 0 0 0 1px var(--line);
    transition: box-shadow 0.15s;
    container-type: inline-size;
  }
  .card:hover { box-shadow: 0 0 0 1px var(--accent-dim); }
  .card.current { box-shadow: 0 0 0 2px var(--accent); }
  .card.selected { box-shadow: 0 0 0 3px var(--select); }
  canvas { display: block; width: 100%; aspect-ratio: 1 / 0.62; cursor: crosshair; touch-action: pan-y; }
  .badge {
    position: absolute; left: 8px; top: 8px; font-size: 11px; font-weight: 600; letter-spacing: 0.02em;
    padding: 2px 8px; border-radius: 99px; background: var(--accent); color: var(--on-accent); cursor: help;
  }
  .icon.heart:hover { color: #ff6b81; }
  .badge.tag { background: rgba(20, 19, 24, 0.62); color: #f3f0ea; font-weight: 500; }
  .label {
    position: absolute; left: 8px; bottom: 6px; max-width: calc(100% - 16px); font-size: 11px; line-height: 1.3;
    padding: 2px 8px; border-radius: 99px; background: rgba(20, 19, 24, 0.62); color: #f3f0ea; cursor: help;
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  }
  .tools { position: absolute; right: 6px; top: 6px; display: flex; gap: 4px; opacity: 0.75; transition: opacity 0.15s; }
  .card:hover .tools, .card.selected .tools, .card:focus-within .tools { opacity: 1; }
  @media (hover: none) { .tools { opacity: 1; } }
  .icon {
    width: 28px; height: 28px; border-radius: 7px; border: none; cursor: pointer; font-size: 13px;
    background: rgba(20, 22, 28, 0.72); color: #fff; display: grid; place-items: center;
  }
  .icon:hover { background: rgba(20, 22, 28, 0.92); }
  .icon.on { background: var(--select); color: #111; }
  /* small cards (phones): the buttons stack down the right edge, the label hides (it is still the tooltip) */
  @container (max-width: 240px) {
    .tools { flex-direction: column; gap: 3px; right: 4px; top: 4px; }
    .icon { width: 22px; height: 22px; font-size: 11px; border-radius: 6px; }
    .badge { left: 5px; top: 5px; font-size: 10px; padding: 1px 6px; }
    .label { display: none; }
  }
</style>
