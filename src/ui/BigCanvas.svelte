<script lang="ts">
  import { SCRIBBLE } from './scribble'
  import type { Brush, StepId } from '../engine/brush'
  import { type Path, type PathPoint, simulatePressure } from '../engine/path'
  import { copyCanvas, makeCanvas, StrokeBuffer, type Canvas, type RGB } from '../engine/raster'
  import { planDual, planStroke } from '../engine/stroke'
  import { demoPlayer } from './scene'
  import { blit, hexToRgb } from './util'

  type Props = {
    brush: Brush
    fg: RGB
    bg: RGB
    step: StepId
    simulate: boolean
    paper: string
    onclose: () => void
    onexport: (b: Brush) => void
    onuse: (b: Brush) => void
  }
  let { brush, fg, bg, step, simulate, paper, onclose, onexport, onuse }: Props = $props()

  let el: HTMLCanvasElement
  let wrap: HTMLDivElement
  // svelte-ignore state_referenced_locally
  let size = $state(Math.round(brush.size as number))
  // svelte-ignore state_referenced_locally
  let paperHex = $state(paper)
  let speed = $state(1)
  let canvas: Canvas | null = null
  let dpr = 1
  let raf = 0

  const sized = (): Brush => ({ ...brush, size })

  function reset() {
    dpr = Math.min(2, window.devicePixelRatio || 1)
    const w = Math.round(wrap.clientWidth * dpr)
    const h = Math.round(wrap.clientHeight * dpr)
    canvas = makeCanvas(w, h, hexToRgb(paperHex))
    blit(el, canvas)
  }
  $effect(() => {
    void paperHex
    reset()
    const t = setTimeout(demo, 150)
    return () => clearTimeout(t)
  })

  function demo() {
    if (raf) cancelAnimationFrame(raf)
    reset()
    const o = { w: canvas!.w, h: canvas!.h, fg, bg, paper: hexToRgb(paperHex), plain: false, step, scribble: [], scale: dpr }
    const player = demoPlayer(sized(), 7, o)
    const dur = (1400 + player.total * 3) / speed
    const start = performance.now()
    const tick = () => {
      const t = (performance.now() - start) / dur
      canvas = player.frame(t)
      blit(el, canvas)
      if (t < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
  }

  let down = false
  let pts: PathPoint[] = []
  let penUsed = false
  let base: Canvas | null = null
  let buf: StrokeBuffer | null = null
  let t0 = 0
  let strokeSeed = 1

  function pos(e: PointerEvent): PathPoint {
    const r = el.getBoundingClientRect()
    const pen = e.pointerType === 'pen'
    return {
      x: (e.clientX - r.left) * dpr, y: (e.clientY - r.top) * dpr,
      p: pen ? Math.max(0.02, e.pressure) : 1, tx: pen ? (e.tiltX || 0) / 90 : 0, ty: pen ? (e.tiltY || 0) / 90 : 0,
      t: (e.timeStamp - t0) / 1000,
    }
  }
  let strokeLen = 0
  let note = $state('')
  function path(): Path {
    const raw: Path = { points: pts, hasTilt: penUsed }
    return simulate && !penUsed ? simulatePressure(raw) : raw
  }
  function onDown(e: PointerEvent) {
    if (raf) { cancelAnimationFrame(raf); raf = 0 }
    down = true
    t0 = e.timeStamp
    penUsed = e.pointerType === 'pen'
    pts = [pos(e)]
    strokeLen = 0
    note = ''
    base = copyCanvas(canvas!)
    strokeSeed++
    buf = new StrokeBuffer(canvas!.w, canvas!.h, sized(), { fg, bg, scale: dpr, under: base ?? undefined, paper: hexToRgb(paperHex) })
    el.setPointerCapture(e.pointerId)
    draw()
  }
  function onMove(e: PointerEvent) {
    if (!down) return
    let full = false
    for (const ev of e.getCoalescedEvents?.() ?? [e]) {
      const q = pos(ev), prev = pts[pts.length - 1]
      const step = Math.hypot(q.x - prev.x, q.y - prev.y) / canvas!.w
      if (step < SCRIBBLE.MIN_STEP / 2) continue
      pts.push(q)
      strokeLen += step
      if (strokeLen >= SCRIBBLE.BIG_STROKE || pts.length >= SCRIBBLE.BIG_POINTS) { full = true; break }
    }
    draw()
    if (full) { onUp(); note = 'Stroke stopped at its maximum length: lift and keep painting' }
  }
  function draw() {
    const b = sized()
    const p = path()
    const dabs = planStroke(b, p, strokeSeed, dpr)
    buf!.addDual(planDual(b, p, strokeSeed, dpr))
    if (dabs.length > buf!.stamped) buf!.add(dabs.slice(buf!.stamped))
    buf!.compositeOnto(canvas!, base!)
    blit(el, canvas!)
  }
  function onUp() { down = false; buf = null }
</script>

<div class="backdrop" role="presentation" onpointerdown={(e) => { if (e.target === e.currentTarget) onclose() }}>
  <div class="modal" role="dialog" aria-label="Big canvas">
    <div class="bar">
      <strong>Test canvas</strong>
      <label title="Brush size in pixels; this is also the size it exports with">Size <input type="range" min="2" max="300" bind:value={size} /> <span class="num">{size}px</span></label>
      <label title="Paper colour of the test canvas">Paper <input type="color" bind:value={paperHex} /></label>
      <button onclick={demo} title="Draw the demo stroke again">▶ Replay demo</button>
      <label title="How fast the demo draws">Speed <input type="range" min="0.25" max="3" step="0.25" bind:value={speed} /></label>
      <button onclick={reset} title="Wipe the test canvas">Clear</button>
      <span class="grow"></span>
      <button onclick={() => onuse(sized())} title="Make this your brush and keep breeding">Use this brush</button>
      <button class="primary" onclick={() => onexport(sized())} title="Download this brush for Photoshop">Export…</button>
      <button onclick={onclose} aria-label="Close" title="Close the test canvas">✕</button>
    </div>
    <div class="area" bind:this={wrap}>
      <canvas title="Draw here to test the brush (pen pressure and tilt work)" bind:this={el} onpointerdown={onDown} onpointermove={onMove} onpointerup={onUp} onpointercancel={onUp}></canvas>
    </div>
    <p class="hint">Draw to test at real size. {simulate ? 'Mouse: slow strokes press harder.' : ''} A pen uses its real pressure and tilt.{#if note} <strong class="note">{note}</strong>{/if}</p>
  </div>
</div>

<style>
  .backdrop { position: fixed; inset: 0; background: rgba(8, 9, 12, 0.7); display: grid; place-items: center; z-index: 20; padding: 16px; }
  .modal { width: min(1200px, 100%); height: min(820px, 100%); background: var(--panel); border-radius: 14px; display: flex; flex-direction: column; overflow: hidden; box-shadow: 0 20px 60px rgba(0, 0, 0, 0.5); }
  .bar { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; padding: 10px 14px; border-bottom: 1px solid var(--line); }
  .bar label { display: flex; align-items: center; gap: 6px; font-size: 13px; color: var(--muted); }
  .num { width: 44px; font-variant-numeric: tabular-nums; color: var(--text); }
  .grow { flex: 1; }
  .area { flex: 1; min-height: 0; position: relative; }
  canvas { position: absolute; inset: 0; width: 100%; height: 100%; cursor: crosshair; touch-action: none; }
  .note { color: var(--accent); font-weight: 600; }
  .hint { margin: 0; padding: 6px 14px 10px; font-size: 12px; color: var(--muted); }
</style>
