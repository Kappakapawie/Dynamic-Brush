<script lang="ts">
  import { writeAbr } from '../engine/abr'
  import { type Brush, on } from '../engine/brush'
  import { grainRecipe, makeGrain } from '../engine/grain'
  import { toBytes } from '../engine/mask'
  import { croppedTip, tipRecipe } from '../engine/tip'
  import { download, maskToPng, slug } from './util'

  let { brush, onclose }: { brush: Brush; onclose: () => void } = $props()
  let name = $state('My Dynamic Brush')

  function abr() {
    const t = croppedTip(tipRecipe(brush))
    const file = writeAbr([{ name, brush, tip: { w: t.w, h: t.h, bytes: toBytes(t) } }])
    download(`${slug(name)}.abr`, new Blob([file as BlobPart], { type: 'application/octet-stream' }))
  }
  async function tipPng() {
    download(`${slug(name)}-tip.png`, await maskToPng(croppedTip(tipRecipe(brush)), true))
  }
  async function grainPng() {
    download(`${slug(name)}-grain.png`, await maskToPng(makeGrain(grainRecipe(brush)), false))
  }
  const missing = $derived(
    [on(brush, 'grainOn') && 'grain (texture)', on(brush, 'dualOn') && 'break-up (dual brush)', on(brush, 'colorOn') && 'colour variation']
      .filter(Boolean)
      .join(', '),
  )
</script>

<div class="backdrop" role="presentation" onpointerdown={(e) => { if (e.target === e.currentTarget) onclose() }}>
  <div class="modal" role="dialog" aria-label="Export">
    <h2>Export for Photoshop</h2>
    <label class="name">Name <input bind:value={name} /></label>
    <div class="row">
      <button class="primary" onclick={abr}>Download .abr brush</button>
      <button onclick={tipPng}>Tip as PNG</button>
      {#if on(brush, 'grainOn')}<button onclick={grainPng}>Grain as PNG</button>{/if}
    </div>
    <p class="note">
      <strong>Open the .abr in Photoshop</strong> (double-click it, or Brushes panel ☰ → Import Brushes). It carries the tip,
      size, angle, roundness, spacing, shape dynamics, scattering, transfer, wet edges, noise and build-up.
    </p>
    {#if missing}
      <p class="warn">
        Not in the .abr yet: {missing}. Those come in the next milestone. For now: download the grain PNG, open it in
        Photoshop and use Edit → Define Pattern, then pick it under Brush Settings → Texture.
      </p>
    {/if}
    <p class="note">Nothing downloads? Some preview pages block downloads; run the app locally (see README).</p>
    <p class="note">If the .abr won't open, the PNG tip still works: open it, Edit → Define Brush Preset.</p>
    <div class="row end"><button onclick={onclose}>Close</button></div>
  </div>
</div>

<style>
  .backdrop { position: fixed; inset: 0; background: rgba(8, 9, 12, 0.7); display: grid; place-items: center; z-index: 30; padding: 16px; }
  .modal { width: min(560px, 100%); background: var(--panel); border-radius: 14px; padding: 20px 22px; box-shadow: 0 20px 60px rgba(0, 0, 0, 0.5); }
  h2 { margin: 0 0 14px; font-size: 18px; }
  .name { display: flex; gap: 10px; align-items: center; margin-bottom: 14px; font-size: 14px; }
  .name input { flex: 1; }
  .row { display: flex; flex-wrap: wrap; gap: 8px; }
  .row.end { justify-content: flex-end; margin-top: 8px; }
  .note, .warn { font-size: 13px; color: var(--muted); line-height: 1.45; }
  .warn { color: var(--warn); }
</style>
