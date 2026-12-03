<script lang="ts">
  import type { Brush } from '../engine/brush'
  import type { RGB } from '../engine/raster'
  import { renderScene } from './scene'
  import { layoutTree } from './tree'
  import { blit } from './util'

  type Node = { id: number; parent: number | null; candidates: Brush[]; at: number }
  let { nodes, currentId, fg, bg, paper, onselect }: { nodes: Node[]; currentId: number | null; fg: RGB; bg: RGB; paper: RGB; onselect: (id: number) => void } = $props()

  const W = 104, H = 58, GX = 18, GY = 12
  const layout = $derived(layoutTree(nodes))
  const byId = $derived(new Map(nodes.map((n) => [n.id, n])))
  const x = (col: number) => col * (W + GX)
  const y = (row: number) => row * (H + GY)

  // thumbnails are drawn once per snapshot and colour set
  const cache = new Map<string, HTMLCanvasElement>()
  function thumb(node: HTMLCanvasElement, b: Brush) {
    const draw = (br: Brush) => {
      const key = JSON.stringify(br) + fg + bg + paper
      const hit = cache.get(key)
      node.width = W * 2
      node.height = H * 2
      if (hit) { node.getContext('2d')!.drawImage(hit, 0, 0); return }
      blit(node, renderScene(br, 3, { w: W * 2, h: H * 2, fg, bg, paper, plain: true, step: 'tip', scribble: [] }))
      const copy = document.createElement('canvas')
      copy.width = node.width; copy.height = node.height
      copy.getContext('2d')!.drawImage(node, 0, 0)
      if (cache.size > 500) cache.clear()
      cache.set(key, copy)
    }
    draw(b)
    return { update: draw }
  }

  let scroller: HTMLDivElement
  $effect(() => {
    const cur = layout.placed.find((p) => p.id === currentId)
    if (cur && scroller) scroller.scrollTo({ left: Math.max(0, x(cur.col) - scroller.clientWidth / 2), top: Math.max(0, y(cur.row) - 40), behavior: 'smooth' })
  })
</script>

<div class="tree" bind:this={scroller}>
  <div class="canvas" style:width="{x(layout.cols) + 8}px" style:height="{y(layout.rows) + 8}px">
    <svg width={x(layout.cols)} height={y(layout.rows)} aria-hidden="true">
      {#each layout.edges as [a, b] (a.id + '-' + b.id)}
        <path d="M{x(a.col) + W} {y(a.row) + H / 2} C {x(a.col) + W + GX / 2} {y(a.row) + H / 2}, {x(b.col) - GX / 2} {y(b.row) + H / 2}, {x(b.col)} {y(b.row) + H / 2}" />
      {/each}
    </svg>
    {#each layout.placed as p (p.id)}
      {@const n = byId.get(p.id)!}
      <button
        class="node"
        class:current={p.id === currentId}
        style:left="{x(p.col)}px"
        style:top="{y(p.row)}px"
        onclick={() => onselect(p.id)}
        title="Go back to this brush ({new Date(n.at).toLocaleTimeString()})"
      >
        <canvas use:thumb={n.candidates[0]} style:width="{W}px" style:height="{H}px"></canvas>
      </button>
    {/each}
  </div>
</div>

<style>
  .tree { overflow: auto; max-height: 240px; border: 1px solid var(--line); border-radius: 12px; padding: 10px; margin: 0 0 10px; background: var(--panel); }
  .canvas { position: relative; }
  svg { position: absolute; inset: 0; pointer-events: none; }
  path { fill: none; stroke: var(--muted); stroke-width: 1.5; opacity: 0.6; }
  .node { position: absolute; padding: 0; border-radius: 8px; overflow: hidden; border: 2px solid transparent; background: none; line-height: 0; }
  .node:hover { border-color: var(--muted); }
  .node.current { border-color: var(--accent); }
</style>
