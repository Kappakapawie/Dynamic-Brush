<script lang="ts">
  import { writeAbr } from '../engine/abr'
  import { type Brush, on } from '../engine/brush'
  import { abrEntry, previewOnly } from '../engine/export'
  import { grainRecipe, makeGrain } from '../engine/grain'
  import { croppedTip, tipRecipe } from '../engine/tip'
  import { download, maskToPng, slug } from './util'

  let { brush, onclose, fg = '#000000', bg = '#ffffff' }: { brush: Brush; onclose: () => void; fg?: string; bg?: string } = $props()
  let name = $state('My Dynamic Brush')

  let status = $state('')
  const onlyHere = $derived(previewOnly(brush))

  async function save(file: string, data: Blob | Promise<Blob>) {
    status = ''
    try {
      const got = await download(file, await data)
      if (got.endsWith('.zip') && !file.endsWith('.zip')) status = `Saved as ${got}: unzip it to get ${file}.`
    } catch (e) {
      const code = (e as { code?: string })?.code
      status = code === 'declined' ? 'Download cancelled.'
        : 'This page can\'t save files here. Try the app in a normal browser tab (see README).'
    }
  }
  function abr() {
    const file = writeAbr([abrEntry(name, brush)])
    save(`${slug(name)}.abr`, new Blob([file as BlobPart], { type: 'application/octet-stream' }))
  }
  function tipPng() { save(`${slug(name)}-tip.png`, maskToPng(croppedTip(tipRecipe(brush)), true)) }
  function grainPng() { save(`${slug(name)}-grain.png`, maskToPng(makeGrain(grainRecipe(brush)), false)) }
</script>

<div class="backdrop" role="presentation" onpointerdown={(e) => { if (e.target === e.currentTarget) onclose() }}>
  <div class="modal" role="dialog" aria-label="Export">
    <h2>Export for Photoshop</h2>
    <label class="name" title="The brush name Photoshop shows">Name <input bind:value={name} /></label>
    <div class="row">
      <button class="primary" onclick={abr} title="The full brush for Photoshop: double-click the file to import it">Download .abr brush</button>
      <button onclick={tipPng} title="Only the tip shape as an image (Edit → Define Brush Preset in Photoshop)">Tip as PNG</button>
      {#if on(brush, 'grainOn')}<button onclick={grainPng} title="Only the texture as an image (Edit → Define Pattern in Photoshop)">Grain as PNG</button>{/if}
    </div>
    <p class="note">
      <strong>Open the .abr in Photoshop</strong> (double-click it, or Brushes panel ☰ → Import Brushes). It carries
      everything you bred: tip, grain (as a pattern inside the file), break-up, stroke, motion, colour, opacity, flow
      and blend mode.
    </p>
    {#if onlyHere.length}
      <p class="note" title="Photoshop brushes can't store these real-media effects; the brush gets the closest Photoshop settings">
        <strong>Preview only:</strong> {onlyHere.join(', ')}. Photoshop gets the closest settings it has.
      </p>
    {/if}
    <p class="note colours" title="Photoshop brushes don't store a colour: they paint with your foreground colour">
      <strong>Colours:</strong> in Photoshop, set the foreground to <span class="sw" style:background={fg}></span> <code>{fg}</code>
      and the background to <span class="sw" style:background={bg}></span> <code>{bg}</code> (colour mixing uses both).
    </p>
    {#if status}<p class="note status" role="status">{status}</p>{/if}
    <p class="note">On claude.ai the brush comes as a .zip (the page may only save common file types): unzip it, then open the .abr.</p>
    <p class="note">If the .abr won't open, the PNG tip still works: open it, Edit → Define Brush Preset.</p>
    <div class="row end"><button onclick={onclose} title="Back to breeding">Close</button></div>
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
  .note { font-size: 13px; color: var(--muted); line-height: 1.45; }
  .sw { display: inline-block; width: 12px; height: 12px; border-radius: 3px; vertical-align: -2px; border: 1px solid rgba(127, 127, 127, 0.5); }
</style>
