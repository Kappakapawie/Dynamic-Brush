<script lang="ts">
  import { onMount } from 'svelte'
  import { type Brush, describe, genesOf, MATERIALS, materialBrush, type StepId, STEPS } from '../engine/brush'
  import { ASPECTS, breed, exploreRound, findSpecial, GENE_BY_ID_STEP, nudgesFor, placeByFantasy, stepsToVary, WORK_ASPECTS, workGenesOf } from '../engine/evolve'
  import type { Path } from '../engine/path'
  import { hashSeed } from '../engine/random'
  import BigCanvas from './BigCanvas.svelte'
  import Card from './Card.svelte'
  import ExportPanel from './ExportPanel.svelte'
  import HistoryTree from './HistoryTree.svelte'
  import { get, set } from './store'
  import { renderScene } from './scene'
  import { blit, hexToRgb } from './util'
  import { ASPECT_HINTS, COLUMN_HINTS, NUDGE_FOOT, NUDGE_HINTS } from './hints'
  import { randomTheme, type Theme, THEMES } from './themes'

  type Mode = 'explore' | 'steps'
  /** One snapshot in the undo tree: a round of nine, and everything needed to return to it. */
  type Snap = {
    id: number; parent: number | null; at: number
    mode: Mode; stepIdx: number; rounds: number; kept: string[]; fine: boolean
    candidates: Brush[]; tags: (string | null)[]; gen: number
    /** ♥ aspects active in this round. */
    heart?: string[]
    /** "Work on" aspects active in this round. */
    work?: string[]
  }
  type Saved = { id: string; name: string; brush: Brush; stepIdx: number; savedAt: number }

  // the step a brush must switch on to show anything new
  const ENABLER: Partial<Record<StepId, string>> = { grain: 'grainOn', breakup: 'dualOn', colour: 'colorOn' }

  let started = $state(false)
  /** Explore (main): whole brushes vary. Steps (advanced): one group of settings at a time. */
  let mode = $state<Mode>('explore')
  /** Aspects kept while exploring (ASPECTS ids). */
  let kept = $state<string[]>([])
  /** Aspects every card must change ("Work on"); never also kept. */
  let work = $state<string[]>([])
  let fine = $state(false)
  let stepIdx = $state(0)
  let rounds = $state(0)
  let lap = $state(1)
  let gen = $state(1)
  let candidates = $state<Brush[]>([])
  /** What each card changed (Explore), shown on the card. */
  let tags = $state<(string | null)[]>([])
  /** ♥: aspects found special in a loved card; kept while exploring until cleared. */
  let heart = $state<string[]>([])
  let hearted = $state(false)
  /** Prefer lively cards (layering, colour variety). */
  let lively = $state(true)
  /** The undo tree: every round ever shown, linked to the round it grew from. */
  let nodes = $state<Snap[]>([])
  let currentId = $state<number | null>(null)
  let showTree = $state(false)
  let visited = $state<number[]>([0])
  let locks = $state<string[]>([])
  let selected = $state<number[]>([])
  let fgHex = $state('#1f1d24')
  let bgHex = $state('#c4553f')
  let paperHex = $state('#f6f1e7')
  let plain = $state(false)
  let simulate = $state(true)
  let scribble = $state<Path[]>([])
  let bigIndex = $state<number | null>(null)
  let bigBrush = $state<Brush | null>(null)
  let exporting = $state<Brush | null>(null)
  let playTokens = $state<number[]>(Array(9).fill(0))
  let saved = $state<Saved[]>([])
  let showLibrary = $state(false)
  let showLocks = $state(false)
  let renderMs = $state<number[]>([])
  let loaded = $state(false)

  const step = $derived(STEPS[stepIdx])
  const fg = $derived(hexToRgb(fgHex))
  const bg = $derived(hexToRgb(bgHex))
  const sceneStep = $derived<StepId>(mode === 'steps' ? step.id : 'tip')
  const scene = $derived({ fg, bg, paper: hexToRgb(paperHex), plain, step: sceneStep, scribble })
  const varySteps = $derived<StepId[]>(mode === 'explore' ? (work.length ? [...new Set(workGenesOf(work).map(GENE_BY_ID_STEP))] : stepsToVary(kept)) : [step.id])
  const nudges = $derived(nudgesFor(varySteps))
  const stepGenes = $derived(genesOf(step.id))
  const lastRender = $derived(renderMs.length === 9 ? Math.round(renderMs.reduce((a, b) => a + b, 0)) : null)
  const seedOf = (i: number) => hashSeed(gen, i)

  const current = $derived(nodes.find((x) => x.id === currentId))

  /** Show a new round of nine and record it in the undo tree as a child of the current round. */
  function setGeneration(kids: Brush[], kidTags: (string | null)[] = []) {
    candidates = kids
    tags = kidTags
    gen++
    selected = []
    renderMs = []
    const id = (nodes.at(-1)?.id ?? 0) + 1
    const snap: Snap = {
      id, parent: currentId, at: Date.now(),
      mode, stepIdx, rounds, kept: [...kept], fine,
      candidates: $state.snapshot(kids) as Brush[], tags: [...kidTags], gen,
      heart: hearted ? [...heart] : undefined,
      work: work.length ? [...work] : undefined,
    }
    nodes = [...nodes.slice(-399), snap]
    currentId = id
  }

  /** Return to any round in the tree. Breeding from there starts a new branch; nothing is lost. */
  function gotoSnap(id: number) {
    const n = nodes.find((x) => x.id === id)
    if (!n) return
    mode = n.mode
    stepIdx = n.stepIdx
    rounds = n.rounds
    kept = [...n.kept]
    fine = n.fine
    candidates = n.candidates
    tags = n.tags
    gen = n.gen
    hearted = !!n.heart
    heart = n.heart ? [...n.heart] : []
    work = n.work ? [...n.work] : []
    selected = []
    renderMs = []
    currentId = id
  }

  function start(materialId: string) {
    nodes = []
    currentId = null
    stepIdx = 0
    rounds = 0
    lap = 1
    visited = [0]
    locks = []
    mode = 'explore'
    kept = []
    work = []
    fine = false
    heart = []
    hearted = false
    scribble = [] // a new brush always starts on the default stroke
    const round = exploreRound([materialBrush(materialId)], [], Date.now() & 0xffff, { look: lookFor('tip'), depth: 0, lively })
    setGeneration(round.brushes, round.tags)
    started = true
  }

  /** Rounds since the material: the depth of a snapshot in the undo tree. */
  function depthOf(id: number | null): number {
    let d = 0
    for (let n = nodes.find((x) => x.id === id); n && n.parent != null; n = nodes.find((x) => x.id === n!.parent)) d++
    return d
  }

  /** Tiny rendering used to keep the nine cards looking different from each other. */
  const lookFor = (st: StepId) => (b: Brush) => renderScene(b, 5, { w: 60, h: 36, fg, bg, paper: hexToRgb(paperHex), plain: true, step: st, scribble: [], draft: true }).rgb

  function breedFrom(parents: Brush[], opts: { explore?: boolean; nudge?: string } = {}) {
    rounds++
    const seed = hashSeed(gen, 77)
    if (mode === 'explore' && !fine && !opts.explore) {
      // the usual Explore round: every card is its own experiment
      const round = exploreRound(parents, kept, seed, { look: lookFor(sceneStep), nudge: opts.nudge, depth: depthOf(currentId) + 1, heart: hearted ? heart : [], lively, work })
      setGeneration(round.brushes, round.tags)
      return
    }
    const locked = mode === 'steps' ? new Set(locks) : new Set<string>()
    const kids = breed(parents, { step: varySteps, locks: locked, explore: opts.explore, fine: fine && !opts.explore, nudge: opts.nudge, look: lookFor(sceneStep) }, seed)
    if (mode === 'explore') {
      const placed = placeByFantasy(kids, kids.map((_, i) => (i === 0 ? null : opts.explore ? 'All new' : 'A little different')))
      setGeneration(placed.brushes, placed.tags)
    } else setGeneration(kids)
  }

  const pick = (i: number) => breedFrom([candidates[i]])

  /** ♥ a card: find what makes it special (against the brush it grew from) and explore around that. */
  function heartCard(i: number) {
    const card = candidates[i]
    const from = i === 0 ? (nodes.find((x) => x.id === current?.parent)?.candidates[0] ?? card) : candidates[0]
    const found = findSpecial(card, from, lookFor('tip')).special
    heart = found
    hearted = true
    fine = false
    breedFrom([card])
  }

  /** Correct what ♥ found: add or remove an aspect, then show a new round around it. */
  function toggleHeart(id: string) {
    heart = heart.includes(id) ? heart.filter((x) => x !== id) : [...heart, id]
    breedFrom([candidates[0]])
  }

  function clearHeart() {
    heart = []
    hearted = false
    breedFrom([candidates[0]])
  }
  const cross = () => breedFrom(selected.map((i) => candidates[i]))
  const explore = () => breedFrom([candidates[0]], { explore: true })
  const nudge = (id: string) => breedFrom([candidates[0]], { nudge: id })

  function toggle(i: number) {
    selected = selected.includes(i) ? selected.filter((x) => x !== i) : [...selected, i].slice(-3)
  }

  /** Steps loop: after the last one you start another lap at Tip, keeping everything chosen. */
  function gotoStep(k: number, from: Brush = candidates[0]) {
    k = (k + STEPS.length) % STEPS.length
    if (k === stepIdx + 1 - STEPS.length) lap++
    stepIdx = k
    rounds = 0
    if (!visited.includes(k)) visited = [...visited, k]
    const id = STEPS[k].id
    const enabler = ENABLER[id]
    // entering an optional step: show variations with it switched on, keep "off" as card 1
    const seedParent = enabler && !from[enabler] ? { ...from, [enabler]: true } : from
    const kids = breed([seedParent], { step: id, locks: new Set(locks), look: lookFor(id) }, hashSeed(gen, k, 31))
    kids[0] = from
    if (enabler && !from[enabler]) kids[1] = seedParent
    setGeneration(kids)
  }

  function back() {
    if (current?.parent != null) gotoSnap(current.parent)
  }

  function setMode(m: Mode) {
    if (m === mode) return
    if (m === 'steps') {
      mode = 'steps'
      gotoStep(stepIdx)
    } else {
        mode = 'explore'
      rounds = 0
      const round = exploreRound([candidates[0]], kept, hashSeed(gen, 55), { look: lookFor('tip'), depth: depthOf(currentId) + 1, heart: hearted ? heart : [], lively, work })
      setGeneration(round.brushes, round.tags)
    }
  }

  function toggleKeep(id: string) {
    const next = kept.includes(id) ? kept.filter((x) => x !== id) : [...kept, id]
    if (stepsToVary(next).length > 0) { kept = next; work = work.filter((x) => x !== id) }
  }

  /** Work on: every card changes this part strongly (and it is no longer kept). */
  function toggleWork(id: string) {
    work = work.includes(id) ? work.filter((x) => x !== id) : [...work, id]
    kept = kept.filter((x) => x !== id) // details (spread, jitter) leave a kept Motion kept
  }

  function toggleLock(id: string) {
    locks = locks.includes(id) ? locks.filter((x) => x !== id) : [...locks, id]
  }

  function addScribble(p: Path) {
    scribble = [...scribble.slice(-7), p]
  }

  function playAll() {
    playTokens = playTokens.map((t) => t + 1)
  }

  let naming = $state<string | null>(null)
  function saveCurrent() {
    const name = (naming ?? '').trim() || `Brush ${saved.length + 1}`
    saved = [{ id: crypto.randomUUID(), name, brush: $state.snapshot(candidates[0]) as Brush, stepIdx, savedAt: Date.now() }, ...saved]
    naming = null
  }

  function resume(s: Saved) {
    showLibrary = false
    started = true
    nodes = []
    currentId = null
    mode = 'explore'
    rounds = 0
    heart = []
    hearted = false
    scribble = []
    const round = exploreRound([s.brush], kept, hashSeed(gen, 91), { look: lookFor('tip'), depth: 0, lively })
    setGeneration(round.brushes, round.tags)
  }

  // persistence -----------------------------------------------------------------------
  onMount(async () => {
    const sess = await get<Record<string, unknown>>('session')
    saved = (await get<Saved[]>('saved')) ?? []
    if (sess && Array.isArray(sess.candidates) && sess.candidates.length) {
      ;({ stepIdx, rounds, gen, candidates, visited, locks, fgHex, bgHex, paperHex, plain, simulate, scribble } = sess as never)
      tags = (sess.tags as (string | null)[]) ?? []
      heart = (sess.heart as string[]) ?? []
      hearted = !!sess.hearted
      lively = sess.lively !== false
      mode = (sess.mode as Mode) ?? 'explore'
      kept = (sess.kept as string[]) ?? []
      work = (sess.work as string[]) ?? []
      fine = !!sess.fine
      nodes = (sess.nodes as Snap[]) ?? []
      currentId = (sess.currentId as number) ?? nodes.at(-1)?.id ?? null
      started = true
    }
    loaded = true
  })

  let saveTimer = 0
  $effect(() => {
    const snap = $state.snapshot({ mode, kept, work, fine, tags, heart, hearted, lively, stepIdx, rounds, gen, candidates, visited, locks, fgHex, bgHex, paperHex, plain, simulate, scribble, nodes, currentId })
    if (!loaded || !started) return
    clearTimeout(saveTimer)
    saveTimer = window.setTimeout(() => set('session', snap), 400)
  })
  $effect(() => {
    const snap = $state.snapshot(saved)
    if (loaded) set('saved', snap)
  })

  function applyTheme(t: Theme) {
    fgHex = t.fg
    bgHex = t.bg
    paperHex = t.paper
  }
  const isTheme = (t: Theme) => fgHex.toLowerCase() === t.fg && bgHex.toLowerCase() === t.bg && paperHex.toLowerCase() === t.paper

  /** Draws a material's sample stroke into a start-screen canvas. */
  function materialPreview(node: HTMLCanvasElement, id: string) {
    const draw = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      const w = Math.round(node.clientWidth * dpr), h = Math.round(node.clientHeight * dpr)
      if (w > 0 && h > 0) blit(node, renderScene(materialBrush(id), 3, { w, h, fg, bg, paper: hexToRgb(paperHex), plain: false, step: 'tip', scribble: [] }))
    }
    requestAnimationFrame(draw)
    return { update: draw }
  }

  function keys(e: KeyboardEvent) {
    if (!started || bigBrush || exporting || (e.target as HTMLElement).tagName === 'INPUT') return
    if (e.key >= '1' && e.key <= '9') pick(Number(e.key) - 1)
    else if (e.key === 'e') explore()
    else if (e.key === 'Backspace' || (e.key === 'z' && (e.ctrlKey || e.metaKey))) back()
    else if (mode === 'steps' && e.key === 'ArrowRight') gotoStep(stepIdx + 1)
    else if (mode === 'steps' && e.key === 'ArrowLeft') gotoStep(stepIdx - 1)
  }
</script>

<svelte:window onkeydown={keys} />

<header>
  <div class="brand"><span class="logo">◐</span> Dynamic Brush</div>
  <div class="colours">
    <label class="check" title="Plain: one stroke on plain paper, without the colour strips and the second stroke"><input type="checkbox" bind:checked={plain} /> Plain</label>
    <label class="check" title="With a mouse, slow strokes press harder"><input type="checkbox" bind:checked={simulate} /> Mouse pressure</label>
  </div>
  <div class="right">
    <button onclick={() => (showLibrary = !showLibrary)} title="Brushes you saved: continue breeding or export them">My brushes ({saved.length})</button>
    {#if started}<button onclick={() => (started = false)} title="Start a new brush from a material (your history and saved brushes stay)">New</button>{/if}
  </div>
</header>

<section class="colourbar" aria-label="Colours">
  <label title="Brush colour: what the brush paints with (Photoshop's foreground colour)">Brush colour <input type="color" bind:value={fgHex} /></label>
  <label title="Second colour: used when the colour mixes along the stroke, for the test strip and the second stroke (Photoshop's background colour)">Second colour <input type="color" bind:value={bgHex} /></label>
  <label title="Paper: the colour you paint on">Paper <input type="color" bind:value={paperHex} /></label>
  <span class="sep" aria-hidden="true"></span>
  <span class="muted" title="Colour themes: one click sets the brush colour, second colour and paper">Themes:</span>
  {#each THEMES as t (t.id)}
    <button class="theme" class:on={isTheme(t)} onclick={() => applyTheme(t)} title={`${t.name}: ${t.hint}`}>
      <span class="sw" style:background={t.paper}><i style:background={t.fg}></i><i style:background={t.bg}></i></span>{t.name}
    </button>
  {/each}
  <button class="theme" onclick={() => applyTheme(randomTheme(Date.now() & 0xffff))} title="Surprise: a random colour pair that goes together">🎲 Surprise</button>
</section>

{#if showLibrary}
  <section class="library">
    {#if saved.length === 0}<p class="muted">No saved brushes yet. Use “Save” while breeding.</p>{/if}
    {#each saved as s (s.id)}
      <div class="saved">
        <span>{s.name}</span>
        <span class="muted">{new Date(s.savedAt).toLocaleDateString()}</span>
        <button onclick={() => resume(s)} title="Keep breeding from this brush">Continue</button>
        <button onclick={() => (exporting = s.brush)} title="Download this brush for Photoshop">Export</button>
        <button onclick={() => (saved = saved.filter((x) => x.id !== s.id))} aria-label="Delete" title="Delete this saved brush">✕</button>
      </div>
    {/each}
  </section>
{/if}

{#if !started}
  <main class="start">
    <h1>Discover a brush</h1>
    <p class="lead">Pick a starting material. You get nine different brushes; click the one you like, and the next nine grow from it.</p>
    <div class="materials">
      {#each MATERIALS as m (m.id)}
        <button class="material" onclick={() => start(m.id)} data-testid="material" title={`Start from ${m.name}: ${describe(materialBrush(m.id))}. You get nine brushes grown from it`}>
          <canvas use:materialPreview={m.id} aria-hidden="true"></canvas>
          <strong>{m.name}</strong>
          <span class="muted">{describe(materialBrush(m.id))}</span>
        </button>
      {/each}
    </div>
  </main>
{:else}
  <div class="modes">
    <button class="mode" class:active={mode === 'explore'} onclick={() => setMode('explore')} title="Explore: nine whole brushes every round; click the one you like">Explore</button>
    <button class="mode" class:active={mode === 'steps'} onclick={() => setMode('steps')} title="Advanced: vary one group of Photoshop settings at a time">Step by step (advanced)</button>
  </div>
  {#if mode === 'steps'}
  <nav class="steps" aria-label="Steps">
    {#each STEPS as st, k (st.id)}
      <button class="step" class:active={k === stepIdx} class:seen={visited.includes(k)} onclick={() => gotoStep(k)} title={`${st.name}: ${st.blurb}`}>
        <span class="n">{k + 1}</span>{st.name}
      </button>
    {/each}
    <span class="step future" title="Coming later">8 Wet mixing</span>
  </nav>
  {/if}

  <main class="breed">
    <div class="toolbar">
      <div class="info">
        {#if mode === 'explore'}
          <strong>{fine ? 'Fine-tune' : 'Explore'}</strong> <span class="muted">· {fine ? 'small changes to your brush' : 'click the brush you like best'} · round {rounds + 1}</span>
        {:else}
          <strong>{step.name}</strong> <span class="muted">· {step.blurb} · round {rounds + 1}{lap > 1 ? ` · lap ${lap}` : ''}</span>
        {/if}
      </div>
      <div class="actions">
        <button onclick={back} disabled={current?.parent == null} title="Back to the round before (Backspace)">↶ Back</button>
        <button class:on={showTree} onclick={() => (showTree = !showTree)} title="Every brush you chose; click one to go back to it">History ({nodes.length})</button>
        <button onclick={explore} title="Nine wild new brushes (E)">✦ Surprise me</button>
        {#if mode === 'explore'}<button class:on={fine} onclick={() => (fine = !fine)} title="Only small changes from now on">{fine ? '✓ Fine-tune' : 'Fine-tune'}</button>{/if}
        {#if mode === 'explore'}<button class:on={lively} onclick={() => (lively = !lively)} title="Prefer brushes with layering and colour life, not just different ones">{lively ? '✓ Lively' : 'Lively'}</button>{/if}
        {#if selected.length >= 2}<button class="primary" onclick={cross} title="Mix the selected brushes into nine new ones">Cross {selected.length}</button>{/if}
        <button onclick={playAll} title="Play the drawing demo on all nine cards">▶ Play all</button>
        {#if scribble.length}<button class="scribbling" onclick={() => (scribble = [])} title="The cards are showing your own drawing. Click to go back to the standard test stroke">✎ Your scribble · ✕ Default stroke</button>{/if}
        {#if naming === null}
          <button onclick={() => (naming = `Brush ${saved.length + 1}`)} title="Save your brush to My brushes">Save</button>
        {:else}
          <form class="save" onsubmit={(e) => { e.preventDefault(); saveCurrent() }}>
            <input id="save-name" bind:value={naming} aria-label="Brush name" title="Name for the saved brush" />
            <button class="primary" type="submit" title="Save with this name">Save</button>
            <button type="button" onclick={() => (naming = null)} aria-label="Cancel" title="Don't save">✕</button>
          </form>
        {/if}
        {#if mode === 'steps'}<button onclick={() => gotoStep(stepIdx + 1)} title="Go on to the next group of settings, keeping your brush">{stepIdx < STEPS.length - 1 ? 'Next step →' : 'Back to Tip ↻'}</button>{/if}
        <button class="primary" onclick={() => (exporting = candidates[0])} title="Download your brush for Photoshop (.abr)">Done · Export</button>
      </div>
    </div>

    {#if showTree}
      <HistoryTree {nodes} {currentId} {fg} {bg} paper={hexToRgb(paperHex)} onselect={gotoSnap} />
    {/if}
    {#if mode === 'explore'}
      <div class="keeps" aria-label="Keep">
        <span class="muted" title="Keep: parts that stay exactly as they are on every card">Keep:</span>
        {#each ASPECTS as a (a.id)}
          <button class="chip keep" class:kept={kept.includes(a.id)} onclick={() => toggleKeep(a.id)} title={`${ASPECT_HINTS[a.id]}. ${kept.includes(a.id) ? 'Kept: stays exactly as it is on every card. Click to let it change' : 'Click to keep it exactly as it is on every card'}`}>
            {kept.includes(a.id) ? '✓' : ''} {a.label}
          </button>
        {/each}
      </div>
      <div class="keeps" aria-label="Work on">
        <span class="muted" title="Work on: parts every card must change, while the rest stays">Work on:</span>
        {#each WORK_ASPECTS as a (a.id)}
          <button class="chip work" class:working={work.includes(a.id)} onclick={() => toggleWork(a.id)} title={`${ASPECT_HINTS[a.id]}. ${work.includes(a.id) ? 'Working on it: every card changes it, the rest stays. Click to stop' : 'Click to make every card change it and keep the rest'}`}>
            {work.includes(a.id) ? '✎' : ''} {a.label}
          </button>
        {/each}
      </div>
      {#if hearted}
        <div class="heartline" aria-label="Special">
          <span class="heart">♥</span>
          <span>{heart.length ? 'Seems special:' : 'Nothing stood out. Tap what you love:'}</span>
          {#each ASPECTS as a (a.id)}
            {#if !kept.includes(a.id)}
              <button class="chip" class:kept={heart.includes(a.id)} onclick={() => toggleHeart(a.id)} title={`${ASPECT_HINTS[a.id]}. ${heart.includes(a.id) ? 'Seems special, so it stays. Click if it is not what you love' : 'Click if this is part of what you love'}`}>{heart.includes(a.id) ? '♥' : '+'} {a.label}</button>
            {/if}
          {/each}
          <button class="chip ghost" onclick={clearHeart} aria-label="Remove heart" title="Remove the heart: explore freely again">✕</button>
        </div>
      {/if}
    {/if}
    <div class="nudges">
      {#each nudges as nd (nd.id)}<button class="chip" onclick={() => nudge(nd.id)} title={`${NUDGE_HINTS[nd.id] ?? nd.label}. ${NUDGE_FOOT}`}>{nd.label}</button>{/each}
      {#if mode === 'steps'}<button class="chip ghost" onclick={() => (showLocks = !showLocks)} title="Show settings you can lock so they never change in this step">🔒 Lock settings {locks.filter((l) => stepGenes.some((g) => g.id === l)).length || ''}</button>{/if}
    </div>
    {#if mode === 'steps' && showLocks}
      <div class="locks">
        {#each stepGenes as g (g.id)}
          <button class="chip" class:locked={locks.includes(g.id)} onclick={() => toggleLock(g.id)} title={locks.includes(g.id) ? `${g.label} is locked: it stays the same. Click to unlock` : `${g.label} can change. Click to lock it`}>{locks.includes(g.id) ? '🔒' : '🔓'} {g.label}</button>
        {/each}
      </div>
    {/if}

    {#if mode === 'explore'}
      <div class="moods" aria-hidden="true"><span title={COLUMN_HINTS[0]}>Realistic</span><span title={COLUMN_HINTS[1]}>In between</span><span title={COLUMN_HINTS[2]}>Fantasy ✦</span></div>
    {/if}
    <div class="grid">
      {#each candidates as b, i (gen + ':' + i)}
        <Card
          brush={b}
          seed={seedOf(i)}
          {scene}
          index={i}
          tag={tags[i] ?? undefined}
          current={i === 0}
          selected={selected.includes(i)}
          {simulate}
          playToken={playTokens[i]}
          onpick={() => pick(i)}
          ontoggle={() => toggle(i)}
          onscribble={addScribble}
          onexpand={() => { bigIndex = i; bigBrush = b }}
          onheart={mode === 'explore' ? () => heartCard(i) : undefined}
          onrendered={(ms) => (renderMs = [...renderMs, ms].slice(-9))}
        />
      {/each}
    </div>
    <p class="foot muted">
      Click a stroke to breed from it · drag on any card to draw, and your scribble repeats on all nine · ＋ to pick 2-3 and
      cross them · keys 1-9, E, Backspace{#if lastRender !== null} · last nine drawn in {lastRender} ms{/if}
    </p>
  </main>
{/if}

{#if bigBrush}
  <BigCanvas
    brush={bigBrush}
    {fg}
    {bg}
    step={sceneStep}
    {simulate}
    paper={paperHex}
    onclose={() => (bigBrush = null)}
    onexport={(b) => (exporting = b)}
    onuse={(b) => { bigBrush = null; const kids = [...candidates]; kids[0] = b; if (bigIndex) kids[bigIndex] = candidates[0]; setGeneration(kids, tags.map((t, i) => (i === 0 ? null : t))) }}
  />
{/if}
{#if exporting}
  <ExportPanel brush={exporting} fg={fgHex} bg={bgHex} onclose={() => (exporting = null)} />
{/if}

<style>
  header { display: flex; align-items: center; gap: 16px; padding: 10px 18px; border-bottom: 1px solid var(--line); flex-wrap: wrap; }
  .brand { font-weight: 700; font-size: 16px; letter-spacing: 0.01em; display: flex; gap: 8px; align-items: center; }
  .logo { color: var(--accent); font-size: 20px; }
  .colourbar { display: flex; flex-wrap: wrap; gap: 6px 10px; align-items: center; padding: 8px 18px; border-bottom: 1px solid var(--line); font-size: 13px; }
  .colourbar label { display: flex; gap: 6px; align-items: center; color: var(--muted); }
  .colourbar .sep { width: 1px; height: 20px; background: var(--line); margin: 0 4px; }
  .theme { display: inline-flex; align-items: center; gap: 6px; padding: 3px 10px 3px 4px; border-radius: 99px; font-size: 12px; }
  .theme.on { border-color: var(--accent); color: var(--accent); }
  .sw { display: inline-flex; gap: 2px; padding: 3px; border-radius: 99px; border: 1px solid var(--line); }
  .sw i { width: 10px; height: 10px; border-radius: 50%; display: block; }
  .colours { display: flex; gap: 14px; align-items: center; flex-wrap: wrap; font-size: 13px; color: var(--muted); }
  .colours label { display: flex; gap: 6px; align-items: center; }
  .right { margin-left: auto; display: flex; gap: 8px; }
  .library { padding: 10px 18px; border-bottom: 1px solid var(--line); display: grid; gap: 6px; }
  .saved { display: flex; gap: 10px; align-items: center; font-size: 14px; }
  .start { max-width: 1100px; margin: 8vh auto; padding: 0 18px; text-align: center; }
  h1 { font-size: 34px; margin: 0 0 8px; }
  .lead { color: var(--muted); margin: 0 0 28px; }
  .materials { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 12px; text-align: left; }
  .material { display: flex; flex-direction: column; gap: 4px; padding: 0 0 10px; border-radius: 12px; overflow: hidden; font-size: 16px; }
  .material canvas { width: 100%; aspect-ratio: 1 / 0.5; display: block; margin-bottom: 4px; }
  .material strong, .material span { padding: 0 12px; }
  .material span { font-size: 12px; }
  .modes { display: flex; gap: 4px; padding: 10px 18px 0; }
  .mode { border-radius: 99px; padding: 6px 14px; background: transparent; border: 1px solid var(--line); color: var(--muted); }
  .mode.active { background: var(--panel-2, #2a2833); color: var(--text); border-color: var(--accent); }
  .keeps { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin: 0 0 6px; font-size: 13px; }
  .heartline { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin: 0 0 6px; font-size: 13px; }
  .heartline .heart { color: #ff6b81; font-size: 16px; }
  .chip.working { background: transparent; color: var(--accent); border-color: var(--accent); border-style: dashed; }
  .chip.kept { background: var(--accent); color: var(--on-accent); border-color: var(--accent); }
  button.scribbling { background: var(--accent); color: var(--on-accent); border-color: var(--accent); }
  button.on { border-color: var(--accent); color: var(--accent); }
  .steps { display: flex; gap: 4px; padding: 10px 18px 0; overflow-x: auto; }
  .step { display: flex; align-items: center; gap: 6px; border-radius: 99px; padding: 6px 12px; background: transparent; border: 1px solid var(--line); color: var(--muted); white-space: nowrap; }
  .step.seen { color: var(--text); }
  .step.active { background: var(--accent); color: var(--on-accent); border-color: var(--accent); }
  .step.future { opacity: 0.45; cursor: default; font-size: 13px; }
  .n { font-size: 11px; opacity: 0.7; }
  .breed { padding: 10px 18px 24px; max-width: 1400px; margin: 0 auto; }
  .toolbar { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; justify-content: space-between; margin: 6px 0 8px; }
  .actions { display: flex; flex-wrap: wrap; gap: 6px; }
  .save { display: flex; gap: 4px; }
  .save input { width: 130px; }
  .nudges, .locks { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 10px; }
  .chip { border-radius: 99px; padding: 4px 12px; font-size: 13px; }
  .chip.ghost { background: transparent; }
  .chip.locked { background: var(--select); color: #111; }
  .grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
  @media (max-width: 720px) { .grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  .moods { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; margin: 6px 0 6px; font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--muted); }
  .moods span { padding-top: 6px; border-top: 2px solid; border-image: linear-gradient(90deg, var(--line), var(--accent)) 1; }
  .moods span:nth-child(2) { text-align: center; }
  .moods span:nth-child(3) { text-align: right; color: var(--accent); }
  @media (max-width: 720px) { .moods { display: none; } }
  .foot { font-size: 12px; margin-top: 12px; }
  .muted { color: var(--muted); }
</style>
