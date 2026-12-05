// Browser check (Playwright): the app loads, breeds and draws without console errors.
// Run: npm run test:e2e  (starts a Vite server itself). SHOTS=dir saves screenshots.
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
let chromium
try { ({ chromium } = require('playwright')) } catch { ({ chromium } = require('/opt/node22/lib/node_modules/playwright')) }

const PORT = 5200 + Math.floor(Math.random() * 700)
const shots = process.env.SHOTS
if (shots) mkdirSync(shots, { recursive: true })
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', String(PORT), '--strictPort'], { stdio: 'pipe' })
await new Promise((res, rej) => {
  server.stdout.on('data', (d) => String(d).includes('Local') && res())
  server.stderr.on('data', (d) => process.stderr.write(d))
  setTimeout(() => rej(new Error('vite did not start')), 20000)
})

const fail = (m) => { console.error('FAIL:', m); process.exitCode = 1 }
const browser = await chromium.launch()
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  const errors = []
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.goto(`http://localhost:${PORT}/`)

  await page.getByTestId('material').first().waitFor()
  await page.waitForTimeout(800)
  if (shots) await page.screenshot({ path: `${shots}/0-materials.png`, fullPage: true })
  await page.getByTestId('material').filter({ hasText: 'Charcoal' }).click()
  const cards = page.getByTestId('card')
  await cards.first().waitFor()
  if ((await cards.count()) !== 9) fail(`expected 9 cards, got ${await cards.count()}`)
  await page.waitForTimeout(500)
  if (shots) await page.screenshot({ path: `${shots}/1-start.png` })

  const pixels = async (i) => cards.nth(i).locator('canvas').evaluate((c) => c.toDataURL().length)
  const before = await pixels(4)
  const t0 = Date.now()
  await cards.nth(4).locator('canvas').click({ position: { x: 40, y: 40 } })
  await page.waitForTimeout(300)
  const after = await pixels(4)
  if (before === after) fail('clicking a card did not breed a new generation')
  console.log('breed round took (wall, incl. wait)', Date.now() - t0, 'ms')
  // everything needs a mouse-over explanation
  const untitled = async () => page.locator('button:not([title]), label:not([title]):has(input)').evaluateAll((els) => els.filter((e) => e.offsetParent && !e.closest('[title]:not(button):not(label)')).map((e) => e.textContent.trim() || e.getAttribute('aria-label')))
  for (const t of await untitled()) fail(`no mouse-over explanation on "${t}"`)
  // colour themes: one click recolours every card
  const plainBefore = await pixels(1)
  await page.locator('.theme[data-theme="space"]').click()
  await page.waitForTimeout(400)
  if ((await pixels(1)) === plainBefore) fail('theme: cards did not change colour')
  if (shots) await page.screenshot({ path: `${shots}/1b-theme.png` })
  // dark paper: every card's stroke must stay visible (light brush colours, lightening blend modes)
  await page.locator('.theme[data-theme="forest"]').click()
  await page.getByText('Plain paper').click()
  await page.waitForTimeout(600)
  const lifts = Array(9).fill(0) // cards animate their stroke, so sample a few times
  for (let t = 0; t < 6; t++) {
    for (let i = 0; i < 9; i++) lifts[i] = Math.max(lifts[i], await cards.nth(i).locator('canvas').evaluate((c) => {
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
      const paper = (d[0] + d[1] + d[2]) / 3
      let best = 0
      for (let k = 0; k < d.length; k += 4) best = Math.max(best, (d[k] + d[k + 1] + d[k + 2]) / 3 - paper)
      return Math.round(best)
    }))
    await page.waitForTimeout(500)
  }
  if (lifts.some((x) => x < 30)) fail(`dark paper: a card is dark on dark (lift per card ${lifts.join(', ')})`)
  console.log('dark paper: every card visible, lift', lifts.join(', '))
  await page.getByText('Plain paper').click()
  await page.locator('.theme[data-theme="ink"]').click()
  // a palette holds several brush colours: clicking it again moves to the next one
  const brushColour = () => page.locator('.colourrow input[type=color]').first().inputValue()
  const ink1 = await brushColour()
  await page.locator('.theme[data-theme="ink"]').click()
  const ink2 = await brushColour()
  if (ink1 === ink2) fail('palette: clicking the active palette again did not change the brush colour')
  if (!(await page.locator('.themename').innerText()).includes('Ink')) fail('palette: left the palette when picking its next brush colour')
  // shuffle loops through the palettes and their brush colours until a palette is picked
  await page.locator('.shuffle').click()
  const c1 = await brushColour()
  await page.waitForTimeout(3300)
  const c2 = await brushColour()
  if (c1 === c2) fail(`shuffle: brush colour did not change (${c1})`)
  console.log('shuffle:', c1, '→', c2)
  await page.locator('.theme[data-theme="ink"]').click()
  if ((await page.locator('.shuffle').getAttribute('aria-pressed')) !== 'false') fail('shuffle: picking a theme did not stop it')
  // pushes: switch on several at once, an opposite switches its partner off, they act on the next round
  const push = (id) => page.locator(`.push[data-push="${id}"]`)
  const isOn = async (id) => (await push(id).getAttribute('class')).includes('working')
  await push('rougher').click()
  await push('softer').click()
  if (!(await isOn('rougher')) || !(await isOn('softer'))) fail('push: could not switch on two pushes')
  await push('smoother').click()
  if (await isOn('rougher')) fail('push: Smoother did not switch Rougher off')
  if (shots) await page.screenshot({ path: `${shots}/1c-push.png` })
  await cards.nth(1).locator('canvas').click({ position: { x: 20, y: 50 } })
  await page.waitForTimeout(300)
  if (!(await isOn('smoother')) || !(await isOn('softer'))) fail('push: pushes should stay on after a round')
  await push('smoother').click()
  await push('softer').click()
  // all nine cards fit on a laptop screen
  const lastCard = await cards.nth(8).boundingBox()
  if (lastCard.y + lastCard.height > 900 + 1) fail(`card 9 ends at ${Math.round(lastCard.y + lastCard.height)} px, below the 900 px window`)
  await page.waitForTimeout(300)
  const foot = await page.locator('.foot').innerText()
  console.log('footer:', foot.split('·').pop().trim())

  // drag on a card: draws, and the scribble replays on all cards
  const box = await cards.nth(2).locator('canvas').boundingBox()
  const other = await pixels(7)
  await page.mouse.move(box.x + 30, box.y + 30)
  await page.mouse.down()
  for (let k = 1; k <= 20; k++) await page.mouse.move(box.x + 30 + k * 10, box.y + 30 + Math.sin(k / 3) * 30)
  await page.mouse.up()
  await page.waitForTimeout(400)
  if ((await pixels(7)) === other) fail('scribble did not replay on other cards')
  if (!(await page.getByText('Default stroke').isVisible())) fail('no Default stroke button after scribbling')
  if (shots) await page.screenshot({ path: `${shots}/2-scribble.png` })
  // undo the last line, then back to the very first stroke pattern
  await page.mouse.move(box.x + 40, box.y + 60)
  await page.mouse.down()
  for (let k = 1; k <= 10; k++) await page.mouse.move(box.x + 40 + k * 12, box.y + 60)
  await page.mouse.up()
  await page.waitForTimeout(300)
  if (!(await page.locator('.strokebar').innerText()).includes('2 lines')) fail('stroke bar: expected 2 lines after a second drag')
  await page.getByText('Undo last line').click()
  if (!(await page.locator('.strokebar').innerText()).includes('1 line')) fail('stroke bar: undo did not remove a line')
  // a very long drag stops at the line's maximum length instead of freezing the page
  {
    const tLong = Date.now()
    await page.mouse.move(box.x + 20, box.y + 70) // away from the tag badge in the corner
    await page.mouse.down()
    for (let k = 0; k < 400; k++) await page.mouse.move(box.x + 20 + (k % 40) * 7, box.y + 70 + (k % 2) * 60 + Math.floor(k / 40) * 3)
    await page.mouse.up()
    await page.waitForTimeout(400)
    const bar = await page.locator('.strokebar').innerText()
    if (!bar.includes('max length')) fail(`long drag: expected "max length" in the stroke bar, got "${bar}"`)
    console.log('long drag handled in', Date.now() - tLong, 'ms')
  }
  // a new brush always starts on the default stroke
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.getByTestId('material').filter({ hasText: 'Charcoal' }).click()
  await page.waitForTimeout(300)
  if (await page.getByText('Default stroke').isVisible()) fail('a new brush kept the old scribble')
  await page.mouse.move(box.x + 30, box.y + 30)
  await page.mouse.down()
  for (let k = 1; k <= 20; k++) await page.mouse.move(box.x + 30 + k * 10, box.y + 30 + Math.sin(k / 3) * 30)
  await page.mouse.up()
  await page.waitForTimeout(400)

  // keep a part, fine-tune, then the advanced step-by-step mode, demo, big canvas, export panel
  await page.getByText('Default stroke').click()
  const steer = (id) => page.locator(`.aspect[data-aspect="${id}"]`)
  await steer('shape').click()
  if (!(await steer('shape').innerText()).includes('🔒')) fail('Steer: one click should keep Shape')
  await cards.nth(3).locator('canvas').click({ position: { x: 40, y: 40 } })
  await page.getByRole('tab', { name: 'Fine-tune' }).click()
  await cards.nth(2).locator('canvas').click({ position: { x: 40, y: 40 } })
  await page.waitForTimeout(300)
  if (shots) await page.screenshot({ path: `${shots}/2b-keep-fine.png` })
  // undo tree: go back to the first round, pick something else: a branch, nothing lost
  await page.getByRole('button', { name: /History/ }).click()
  const nodes = page.locator('.tree .node')
  const snaps = await nodes.count()
  await nodes.first().click()
  await page.waitForTimeout(300)
  await page.getByRole('tab', { name: 'Fine-tune' }).click()
  await cards.nth(6).locator('canvas').click({ position: { x: 40, y: 40 } })
  await page.waitForTimeout(400)
  if ((await nodes.count()) !== snaps + 1) fail(`undo tree: expected ${snaps + 1} snapshots, got ${await nodes.count()}`)
  const rows = await page.locator('.tree .node').evaluateAll((els) => new Set(els.map((e) => e.style.top)).size)
  if (rows < 2) fail('undo tree: going back and picking again did not open a branch')
  if (shots) await page.screenshot({ path: `${shots}/2c-tree.png` })
  console.log('undo tree:', await nodes.count(), 'snapshots in', rows, 'rows')
  // ♥ a card: the app says what seems special, and the next round explores around it
  await cards.nth(3).hover()
  await cards.nth(3).getByLabel('Heart').click()
  await page.waitForTimeout(400)
  if (!(await page.locator('.heartline').isVisible())) fail('♥: no "seems special" line')
  console.log('heart:', (await page.locator('.heartline').innerText()).replace(/\s+/g, ' '))
  if (!(await page.getByText('Closer to ♥').isVisible())) fail('♥: no "Closer to ♥" card')
  if (shots) await page.screenshot({ path: `${shots}/2d-heart.png` })
  await page.getByLabel('Remove heart').click()
  await page.waitForTimeout(300)
  if (await page.locator('.heartline').isVisible()) fail('♥: could not remove the heart')
  // Work on: every card changes that part
  await steer('texture').click() // free → keep
  await steer('texture').click() // keep → work on
  if (!(await steer('texture').innerText()).includes('✎')) fail('Steer: two clicks should work on Texture')
  await cards.nth(1).locator('canvas').click({ position: { x: 40, y: 40 } })
  await page.waitForTimeout(400)
  const worked = await page.locator('.badge.tag', { hasText: 'New texture' }).count()
  if (worked < 7) fail(`Work on: expected 7 "New texture" cards, got ${worked}`)
  if (shots) await page.screenshot({ path: `${shots}/2e-work.png` })
  await steer('texture').click() // work on → free
  if ((await steer('texture').innerText()).match(/🔒|✎/)) fail('Steer: a third click should set Texture free')
  await steer('spread').click() // details go straight to work on
  await cards.nth(0).locator('canvas').click({ position: { x: 40, y: 40 } })
  await page.waitForTimeout(400)
  if ((await page.locator('.badge.tag', { hasText: 'New spread' }).count()) < 7) fail('Work on Spread: expected 7 "New spread" cards')
  if (shots) await page.screenshot({ path: `${shots}/2f-spread.png` })
  await steer('spread').click()
  await page.getByRole('tab', { name: 'Step by step', exact: true }).click()
  await page.getByText('Next step →').click()
  await page.waitForTimeout(300)
  // spec 008: the Grain step lists the mix settings with the other texture settings
  await page.getByText('🔒 Lock settings').click()
  if ((await page.getByRole('button', { name: /Mix textures/ }).count()) !== 1) fail('Grain step: no "Mix textures" setting')
  await page.getByText('🔒 Lock settings').click()
  await page.getByText('▶ Play all').click()
  await page.waitForTimeout(700)
  if (shots) await page.screenshot({ path: `${shots}/3-grain-demo.png` })
  await page.waitForTimeout(2500)
  await cards.nth(1).hover()
  await cards.nth(1).getByLabel('Open big canvas').click()
  await page.getByRole('dialog', { name: 'Big canvas' }).waitFor()
  await page.waitForTimeout(2500)
  if (shots) await page.screenshot({ path: `${shots}/4-big.png` })
  await page.getByText('Export…').click()
  const dl = page.waitForEvent('download')
  await page.getByText('Download .abr brush').click()
  const file = await dl
  console.log('downloaded', file.suggestedFilename())
  // spec 007: start Pencil, pick right-hand cards for 4 rounds; the left column is still a pencil
  await page.goto(page.url())
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.getByTestId('material').filter({ hasText: 'Pencil' }).first().click()
  await page.waitForTimeout(300)
  for (let round = 0; round < 4; round++) {
    await cards.nth([2, 5, 8][round % 3]).locator('canvas').click({ position: { x: 20, y: 60 } })
    await page.waitForTimeout(250)
  }
  const penLabels = await page.locator('[data-testid=card] .label').allInnerTexts()
  if (![3, 6].every((i) => /^Pencil \d?[HB]/.test(penLabels[i] ?? ''))) fail(`Pencil: the left column should stay pencil: ${penLabels.join(' | ')}`)
  if (shots) await page.screenshot({ path: `${shots}/4b-pencil.png` })
  console.log('pencil: left column still pencil after 4 right picks')
  // spec 008: Texture is all about the texture: real left, unreal right, mixes appear
  await page.goto(page.url())
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.getByTestId('material').filter({ has: page.locator('strong', { hasText: /^Texture$/ }) }).click()
  await page.waitForTimeout(300)
  let mixes = 0, texLabels = []
  for (let round = 0; round < 8; round++) {
    await cards.nth([2, 5, 8][round % 3]).locator('canvas').click({ position: { x: 20, y: 60 } })
    await page.waitForTimeout(250)
    texLabels = await page.locator('[data-testid=card] .label').allInnerTexts()
    mixes += texLabels.filter((l) => / × | in | \+ | ↔ | collage with /.test(l)).length
  }
  if (new Set(texLabels.map((l) => l.split(' · ')[1])).size < 7) fail(`Texture: a round should show new textures on every card: ${texLabels.join(' | ')}`)
  if (mixes < 3) fail(`Texture: mixes should appear within 8 rounds (saw ${mixes})`)
  if (shots) await page.screenshot({ path: `${shots}/4c-texture.png` })
  console.log(`texture: ${mixes} mixed cards in 8 rounds`)
  // spec 004: materials keep their identity; Texture is one material; Become… swaps the tool
  await page.keyboard.press('Escape')
  await page.goto(page.url())
  await page.getByRole('button', { name: 'New', exact: true }).click()
  const names = await page.getByTestId('material').locator('strong').allInnerTexts()
  if (names.length !== 11 || !names.includes('Texture') || !names.includes('Oil') || !names.includes('Marker') || names.some((n) => /Bark|Stone|Crosshatch/.test(n))) fail(`start screen materials: ${names.join(', ')}`)
  await page.getByTestId('material').filter({ hasText: 'Ink' }).first().click()
  await page.waitForTimeout(300)
  for (let round = 0; round < 5; round++) {
    await cards.nth(1 + (round % 8)).locator('canvas').click({ position: { x: 20, y: 60 } })
    await page.waitForTimeout(250)
  }
  const labels = await page.locator('[data-testid=card] .label').allInnerTexts()
  if (labels.some((l) => !/^(Round tip|Fine liner|Technical pen|Dip pen|Brush pen)/.test(l))) fail(`Ink: every card should keep a round tip after 5 rounds: ${labels.join(' | ')}`)
  if (!(await page.locator('header .mat').innerText()).includes('Ink')) fail('top bar does not name the material')
  await page.locator('.become[data-material="charcoal"]').click()
  await page.waitForTimeout(300)
  if (!(await page.locator('header .mat').innerText()).includes('Charcoal')) fail('Become Charcoal did not change the material')
  const charLabels = await page.locator('[data-testid=card] .label').allInnerTexts()
  if (charLabels.some((l) => !/^((Grainy|Torn) tip|Vine|Willow|Charcoal pencil|Compressed)/.test(l))) fail(`Charcoal: every card needs a grainy or torn tip: ${charLabels.join(' | ')}`)
  if (shots) await page.screenshot({ path: `${shots}/5-become.png` })
  console.log('materials: ink kept 5 rounds; became charcoal')
  // spec 005: Become Oil makes every card wet paint
  await page.locator('.become[data-material="oil"]').click()
  await page.waitForTimeout(400)
  if (!(await page.locator('header .mat').innerText()).includes('Oil')) fail('Become Oil did not change the material')
  const oilLabels = await page.locator('[data-testid=card] .label').allInnerTexts()
  if (oilLabels.some((l) => !/firm paint|wet paint|very wet/.test(l))) fail(`Oil: every card should be wet paint: ${oilLabels.join(' | ')}`)
  if (shots) await page.screenshot({ path: `${shots}/6-oil.png` })
  console.log('oil: every card is wet paint')
  // spec 006: Watercolour granulates/blooms/bleeds; Marker cards read as markers
  await page.locator('.become[data-material="watercolour"]').click()
  await page.waitForTimeout(400)
  const wcLabels = await page.locator('[data-testid=card] .label').allInnerTexts()
  if (wcLabels.filter((l) => /granulating|blooms|bleeding edges/.test(l)).length < 5) fail(`Watercolour: most cards should show its new effects: ${wcLabels.join(' | ')}`)
  await page.locator('.become[data-material="marker"]').click()
  await page.waitForTimeout(400)
  const mkLabels = await page.locator('[data-testid=card] .label').allInnerTexts()
  if (mkLabels.some((l) => !/marker/.test(l))) fail(`Marker: every card should be a marker: ${mkLabels.join(' | ')}`)
  if (shots) await page.screenshot({ path: `${shots}/7-marker.png` })
  console.log('watercolour shows its effects; marker cards are markers')
  if (errors.length) fail('console errors:\n' + errors.join('\n'))
  else console.log('no console errors')
} finally {
  await browser.close()
  server.kill()
}

process.exit(process.exitCode ?? 0)
