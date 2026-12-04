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

  /** Steer chip: one row instead of Keep + Work on. Main parts cycle free → 🔒 keep → ✎ work on → free;
   *  the details (spread, jitter) only have free → ✎ work on. */
  const isDetail = (id: string) => !ASPECTS.some((a) => a.id === id)
  const steerState = (id: string): 'free' | 'keep' | 'work' => (work.includes(id) ? 'work' : kept.includes(id) ? 'keep' : 'free')
  function cycleSteer(id: string) {
    const st = steerState(id)
    if (st === 'work') work = work.filter((x) => x !== id)
    else if (st === 'keep' || isDetail(id)) toggleWork(id)
    else {
      const before = kept.length
      toggleKeep(id)
      if (kept.length === before) toggleWork(id) // everything else is kept: it can only be worked on
    }
  }
  function steerHint(id: string): string {
    const st = steerState(id)
    const now = st === 'keep' ? 'Now 🔒 kept: stays exactly as it is on every card.'
      : st === 'work' ? 'Now ✎ worked on: every card changes it, the rest stays.'
      : 'Now free: it may change, like everything else.'
    const next = st === 'free' ? (isDetail(id) ? 'Click to work on it' : 'Click to keep it') : st === 'keep' ? 'Click to work on it instead' : 'Click to set it free'
    return `${ASPECT_HINTS[id]}. ${now} ${next}`
  }

  /** Drop-down menus in the top bar and the side panel. */
  let menu = $state<'colours' | 'push' | null>(null)
  let steerOpen = $state(false)
  function closeMenus(e: PointerEvent) {
    if (menu && !(e.target as HTMLElement).closest('.menuwrap')) menu = null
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

<svelte:window onkeydown={keys} onpointerdown={closeMenus} />

{#snippet coloursMenu()}
  <div class="menuwrap">
    <button class="trigger" class:on={menu === 'colours'} onclick={() => (menu = menu === 'colours' ? null : 'colours')} aria-expanded={menu === 'colours'} title="Colours: the brush colour, second colour and paper, or a whole colour theme">
      <span class="sw" style:background={paperHex}><i style:background={fgHex}></i><i style:background={bgHex}></i></span> Colours ▾
    </button>
    {#if menu === 'colours'}
      <div class="pop colourpop" role="dialog" aria-label="Colours">
        <div class="pickers">
          <label title="Brush colour: what the brush paints with (Photoshop's foreground colour)"><input type="color" bind:value={fgHex} /> Brush colour</label>
          <label title="Second colour: used when the colour mixes along the stroke, for the test strip and the second stroke (Photoshop's background colour)"><input type="color" bind:value={bgHex} /> Second colour</label>
          <label title="Paper: the colour you paint on"><input type="color" bind:value={paperHex} /> Paper</label>
        </div>
        <h4 title="Colour themes: one click sets the brush colour, second colour and paper">Themes</h4>
        <div class="themes">
          {#each THEMES as t (t.id)}
            <button class="theme" class:on={isTheme(t)} onclick={() => applyTheme(t)} title={`${t.name}: ${t.hint}`}>
              <span class="sw" style:background={t.paper}><i style:background={t.fg}></i><i style:background={t.bg}></i></span>{t.name}
            </button>
          {/each}
          <button class="theme" onclick={() => applyTheme(randomTheme(Date.now() & 0xffff))} title="Surprise: a random colour pair that goes together">🎲 Surprise</button>
        </div>
        <h4>Cards</h4>
        <label class="check" title="Plain: one stroke on plain paper, without the colour strips and the second stroke"><input type="checkbox" bind:checked={plain} /> Plain paper (no test strips)</label>
      </div>
    {/if}
  </div>
{/snippet}

<header>
  <div class="brand"><span class="logo">◐</span> Dynamic Brush</div>
  {#if started}
    <span class="info muted">
      {#if mode === 'explore'}{fine ? 'Fine-tune · small changes' : 'Click the brush you like'} · round {rounds + 1}
      {:else}{step.name} · round {rounds + 1}{lap > 1 ? ` · lap ${lap}` : ''}{/if}
    </span>
    <button onclick={back} disabled={current?.parent == null} title="Back to the round before (Backspace)">↶ Back</button>
    <button class:on={showTree} onclick={() => (showTree = !showTree)} title="Every brush you chose; click one to go back to it">History ({nodes.length})</button>
  {/if}
  <span class="grow"></span>
  {#if started && scribble.length}<button class="scribbling" onclick={() => (scribble = [])} title="The cards are showing your own drawing. Click to go back to the standard test stroke">✎ Your scribble · ✕ Default stroke</button>{/if}
  {#if started && selected.length >= 2}<button class="primary" onclick={cross} title="Mix the selected brushes into nine new ones">Cross {selected.length}</button>{/if}
  {@render coloursMenu()}
  {#if started}
    <button onclick={explore} title="Nine wild new brushes (E)">✦ Surprise me</button>
    {#if naming === null}
      <button onclick={() => (naming = `Brush ${saved.length + 1}`)} title="Save your brush to My brushes">Save</button>
    {:else}
      <form class="save" onsubmit={(e) => { e.preventDefault(); saveCurrent() }}>
        <input id="save-name" bind:value={naming} aria-label="Brush name" title="Name for the saved brush" />
        <button class="primary" type="submit" title="Save with this name">Save</button>
        <button type="button" onclick={() => (naming = null)} aria-label="Cancel" title="Don't save">✕</button>
      </form>
    {/if}
  {/if}
  <button onclick={() => (showLibrary = !showLibrary)} title="Brushes you saved: continue breeding or export them">My brushes ({saved.length})</button>
  {#if started}
    <button onclick={() => (started = false)} title="Start a new brush from a material (your history and saved brushes stay)">New</button>
    <button class="primary" onclick={() => (exporting = candidates[0])} title="Download your brush for Photoshop (.abr)">Done · Export</button>
  {/if}
</header>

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
  <div class="layout">
    <aside class="side" class:open={steerOpen} aria-label="Steer">
      <button class="steertoggle" onclick={() => (steerOpen = !steerOpen)} aria-expanded={steerOpen} title="Show or hide the steering controls">
        Steer {steerOpen ? '▴' : '▾'}
        <span class="muted">{[...kept.map((k) => '🔒' + k), ...work.map((k) => '✎' + k)].join(' ')}</span>
      </button>
      <div class="sidebody">
        {#if mode === 'explore'}
          <section>
            <h4 title="Steer what the next nine cards change. Click a part to cycle it">Steer · click to cycle</h4>
            <div class="chips">
              {#each WORK_ASPECTS as a (a.id)}
                {@const st = steerState(a.id)}
                <button class="chip aspect" class:kept={st === 'keep'} class:working={st === 'work'} data-aspect={a.id} onclick={() => cycleSteer(a.id)} title={steerHint(a.id)}>
                  {st === 'keep' ? '🔒 ' : st === 'work' ? '✎ ' : ''}{a.label}
                </button>
              {/each}
            </div>
            <p class="legend muted">free → 🔒 keep → ✎ work on</p>
          </section>
          {#if hearted}
            <section class="heartline" aria-label="Special">
              <h4><span class="heart">♥</span> {heart.length ? 'Seems special' : 'Nothing stood out: tap what you love'}</h4>
              <div class="chips">
                {#each ASPECTS as a (a.id)}
                  {#if !kept.includes(a.id)}
                    <button class="chip" class:kept={heart.includes(a.id)} onclick={() => toggleHeart(a.id)} title={`${ASPECT_HINTS[a.id]}. ${heart.includes(a.id) ? 'Seems special, so it stays. Click if it is not what you love' : 'Click if this is part of what you love'}`}>{heart.includes(a.id) ? '♥' : '+'} {a.label}</button>
                  {/if}
                {/each}
                <button class="chip ghost" onclick={clearHeart} aria-label="Remove heart" title="Remove the heart: explore freely again">✕</button>
              </div>
            </section>
          {/if}
        {:else}
          <section>
            <h4 title="Advanced: vary one group of Photoshop settings at a time">Step</h4>
            <div class="chips">
              {#each STEPS as st, k (st.id)}
                <button class="chip step" class:kept={k === stepIdx} class:seen={visited.includes(k)} onclick={() => gotoStep(k)} title={`${st.name}: ${st.blurb}`}>{k + 1} {st.name}</button>
              {/each}
            </div>
            <p class="legend muted">{step.blurb}</p>
            <button onclick={() => gotoStep(stepIdx + 1)} title="Go on to the next group of settings, keeping your brush">{stepIdx < STEPS.length - 1 ? 'Next step →' : 'Back to Tip ↻'}</button>
          </section>
          <section>
            <button class="chip ghost" onclick={() => (showLocks = !showLocks)} title="Show settings you can lock so they never change in this step">🔒 Lock settings {locks.filter((l) => stepGenes.some((g) => g.id === l)).length || ''}</button>
            {#if showLocks}
              <div class="chips locks">
                {#each stepGenes as g (g.id)}
                  <button class="chip" class:locked={locks.includes(g.id)} onclick={() => toggleLock(g.id)} title={locks.includes(g.id) ? `${g.label} is locked: it stays the same. Click to unlock` : `${g.label} can change. Click to lock it`}>{locks.includes(g.id) ? '🔒' : '🔓'} {g.label}</button>
                {/each}
              </div>
            {/if}
          </section>
        {/if}

        <section>
          <h4 title="Push your brush one way: nine new versions of it">Push</h4>
          <div class="menuwrap">
            <button class="trigger wide" class:on={menu === 'push'} onclick={() => (menu = menu === 'push' ? null : 'push')} aria-expanded={menu === 'push'} title={NUDGE_FOOT}>Push this brush ▾</button>
            {#if menu === 'push'}
              <div class="pop pushpop" role="menu" aria-label="Push">
                {#each nudges as nd (nd.id)}
                  <button class="pushitem" role="menuitem" onclick={() => { menu = null; nudge(nd.id) }} title={`${NUDGE_HINTS[nd.id] ?? nd.label}. ${NUDGE_FOOT}`}>
                    <strong>{nd.label}</strong><span class="muted">{(NUDGE_HINTS[nd.id] ?? '').replace(/^[^:]*:\s*/, '')}</span>
                  </button>
                {/each}
              </div>
            {/if}
          </div>
        </section>

        <section>
          <h4>Options</h4>
          <div class="chips">
            {#if mode === 'explore'}
              <button class="chip" class:kept={fine} onclick={() => (fine = !fine)} title="Only small changes from now on">{fine ? '✓ ' : ''}Fine-tune</button>
              <button class="chip" class:kept={lively} onclick={() => (lively = !lively)} title="Prefer brushes with layering and colour life, not just different ones">{lively ? '✓ ' : ''}Lively</button>
            {/if}
            <button class="chip" onclick={playAll} title="Play the drawing demo on all nine cards">▶ Play all</button>
            <button class="chip" class:kept={simulate} onclick={() => (simulate = !simulate)} title="With a mouse, slow strokes press harder">{simulate ? '✓ ' : ''}Mouse pressure</button>
          </div>
          <div class="modes">
            <button class="mode" class:active={mode === 'explore'} onclick={() => setMode('explore')} title="Explore: nine whole brushes every round; click the one you like">Explore</button>
            <button class="mode" class:active={mode === 'steps'} onclick={() => setMode('steps')} title="Advanced: vary one group of Photoshop settings at a time">Step by step</button>
          </div>
        </section>

        <p class="foot muted">
          Click a card to breed from it · drag on a card to scribble, it repeats on all nine · ＋ picks 2-3 to cross ·
          keys 1-9, E, Backspace{#if lastRender !== null} · drawn in {lastRender} ms{/if}
        </p>
      </div>
    </aside>

    <main class="breed">
      {#if showTree}
        <HistoryTree {nodes} {currentId} {fg} {bg} paper={hexToRgb(paperHex)} onselect={gotoSnap} />
      {/if}
      <div class="board">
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
      </div>
    </main>
  </div>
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
  header { display: flex; align-items: center; gap: 8px; padding: 8px 16px; border-bottom: 1px solid var(--line); flex-wrap: wrap; min-height: 52px; }
  .brand { font-weight: 700; font-size: 16px; letter-spacing: 0.01em; display: flex; gap: 8px; align-items: center; margin-right: 6px; }
  .logo { color: var(--accent); font-size: 20px; }
  .info { font-size: 13px; margin-right: 4px; }
  .grow { flex: 1; }
  .menuwrap { position: relative; }
  .trigger { display: inline-flex; align-items: center; gap: 6px; }
  .trigger.wide { width: 100%; justify-content: space-between; }
  .pop { position: absolute; z-index: 20; top: calc(100% + 6px); background: var(--panel); border: 1px solid var(--line); border-radius: 12px; box-shadow: 0 12px 32px rgba(0, 0, 0, 0.5); padding: 12px; }
  .colourpop { right: 0; width: min(440px, calc(100vw - 24px)); }
  .pushpop { position: static; margin-top: 6px; max-height: 55vh; overflow: auto; padding: 4px; display: grid; gap: 2px; box-shadow: none; }
  .pushitem { display: grid; gap: 1px; text-align: left; border: 0; background: transparent; padding: 6px 8px; border-radius: 8px; }
  .pushitem:hover { background: var(--bg); }
  .pushitem strong { font-size: 13px; font-weight: 600; }
  .pushitem span { font-size: 12px; }
  .pickers { display: grid; gap: 6px; font-size: 13px; }
  .pickers label, .check { display: flex; gap: 8px; align-items: center; font-size: 13px; }
  .themes { display: flex; flex-wrap: wrap; gap: 6px; }
  .theme { display: inline-flex; align-items: center; gap: 6px; padding: 3px 10px 3px 4px; border-radius: 99px; font-size: 12px; }
  .theme.on { border-color: var(--accent); color: var(--accent); }
  .sw { display: inline-flex; gap: 2px; padding: 3px; border-radius: 99px; border: 1px solid var(--line); }
  .sw i { width: 10px; height: 10px; border-radius: 50%; display: block; }
  h4 { margin: 0 0 6px; font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--muted); font-weight: 600; }
  .pop h4 { margin-top: 12px; }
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

  .layout { display: flex; align-items: flex-start; }
  .side { width: 240px; flex: none; position: sticky; top: 0; max-height: calc(100dvh - 52px); overflow-y: auto; border-right: 1px solid var(--line); padding: 14px; align-self: stretch; }
  .sidebody { display: flex; flex-direction: column; gap: 16px; min-height: calc(100dvh - 82px); }
  .steertoggle { display: none; }
  .chips { display: flex; flex-wrap: wrap; gap: 5px; }
  .chip { border-radius: 99px; padding: 4px 11px; font-size: 13px; }
  .chip.ghost { background: transparent; }
  .chip.kept { background: #1c2738; color: #a9ccff; border-color: #6f9fe0; }
  .chip.working { background: #2e2318; color: var(--accent); border-color: var(--accent); }
  .chip.locked { background: var(--select); color: #111; }
  .chip.step:not(.seen) { color: var(--muted); }
  .legend { font-size: 11px; margin: 6px 0 0; }
  .heartline .heart { color: #ff6b81; font-size: 14px; }
  .modes { display: flex; gap: 4px; margin-top: 10px; }
  .mode { border-radius: 99px; padding: 4px 11px; font-size: 12px; background: transparent; color: var(--muted); }
  .mode.active { color: var(--text); border-color: var(--accent); }
  .foot { font-size: 11px; margin: auto 0 0; line-height: 1.5; }
  button.scribbling { background: var(--accent); color: var(--on-accent); border-color: var(--accent); }
  button.on { border-color: var(--accent); color: var(--accent); }
  .save { display: flex; gap: 4px; }
  .save input { width: 130px; }

  .breed { flex: 1; min-width: 0; padding: 10px 16px 16px; }
  /* the board shrinks with the window height so all nine cards fit without scrolling (cards are 1 : 0.62) */
  .board { max-width: max(560px, calc((100dvh - 52px - 26px - 26px - 24px) / 0.62 + 24px)); margin: 0 auto; }
  .grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
  .moods { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; margin: 0 0 8px; font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--muted); }
  .moods span { padding-top: 5px; border-top: 2px solid; border-image: linear-gradient(90deg, var(--line), var(--accent)) 1; }
  .moods span:nth-child(2) { text-align: center; }
  .moods span:nth-child(3) { text-align: right; color: var(--accent); }
  .muted { color: var(--muted); }

  @media (max-width: 860px) {
    header { gap: 6px; padding: 8px 12px; }
    header button, header .trigger { padding: 5px 9px; font-size: 13px; }
    .brand { font-size: 15px; width: 100%; }
    .info { display: none; }
    .layout { display: block; }
    .side { position: static; width: auto; max-height: none; border-right: 0; border-bottom: 1px solid var(--line); padding: 8px 12px; }
    .steertoggle { display: flex; gap: 8px; width: 100%; align-items: center; text-align: left; overflow: hidden; white-space: nowrap; }
    .sidebody { display: none; min-height: 0; padding-top: 12px; }
    .side.open .sidebody { display: flex; }
    .breed { padding: 10px 12px 16px; }
    .board { max-width: none; }
    .grid { gap: 8px; }
    .moods { gap: 8px; }
  }
  /* phones: three columns would make cards too small to see and tap; two columns, no column labels */
  @media (max-width: 560px) {
    .grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .moods { display: none; }
  }
</style>
