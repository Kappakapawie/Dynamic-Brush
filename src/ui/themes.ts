/**
 * Colour themes: one click sets the brush colour (Photoshop foreground), the second colour
 * (background, used by colour mixing, the test strip and the second stroke) and the paper.
 */
export type Theme = { id: string; name: string; fg: string; bg: string; paper: string; hint: string; brushes: string[] }
/** The three colours the cards use. */
export type Colours = { fg: string; bg: string; paper: string }

const theme = (id: string, name: string, brushes: string[], bg: string, paper: string, hint: string): Theme =>
  ({ id, name, fg: brushes[0], bg, paper, hint, brushes })

/** Each palette has a second colour and paper, and several brush colours to try on them. */
export const THEMES: Theme[] = [
  theme('ink', 'Ink & paper', ['#1f1d24', '#2b3a67', '#5a2a27', '#3d4a3a'], '#c4553f', '#f6f1e7', 'Inks (black, indigo, sepia, green-black) and brick red on warm paper'),
  theme('nature', 'Nature', ['#3f5a2a', '#6b8f3a', '#5c4128', '#4a7a8c'], '#9a6a34', '#f1ecdc', 'Moss, leaf, earth and sky with bark brown on linen'),
  theme('forest', 'Forest night', ['#9ccf7a', '#d9e8b0', '#7fb8a4', '#e0b25c'], '#2f6b4f', '#111a16', 'Fern, lichen, mist and firefly on a dark forest floor'),
  theme('space', 'Space', ['#e0559b', '#8fd3ff', '#f4e7a1', '#b693ff'], '#6a5cff', '#12142a', 'Nebula pink, star blue, starlight and violet on the night sky'),
  theme('beach', 'Beach', ['#1f7a8c', '#2a9d8f', '#e76f51', '#264653'], '#f08a5d', '#fbf3e4', 'Ocean teal, sea green, sunset and deep water with coral on sand'),
  theme('ocean', 'Deep ocean', ['#0b3954', '#087e8b', '#3c6e71', '#5b2a86'], '#2bb3a3', '#e8f1f2', 'Deep blue, reef, kelp and abyss violet with lagoon on sea foam'),
  theme('autumn', 'Autumn', ['#a6401f', '#7b2d26', '#c97b2a', '#5a4a2f'], '#e2a63b', '#f6efe3', 'Rust, maroon, amber and walnut with gold leaves on cream'),
  theme('desert', 'Desert', ['#7a3b22', '#b5523b', '#4f6d7a', '#8a6d3b'], '#e9b872', '#fdf6e9', 'Red rock, clay, dusk sky and sage with dune on bleached sand'),
  theme('fire', 'Fire', ['#ffb400', '#ff6a1a', '#fff1b8', '#d7263d'], '#c81d11', '#1a0f0a', 'Flame, ember glow, white heat and crimson with ember red on soot'),
  theme('neon', 'Neon city', ['#ff2e88', '#2ef2ff', '#b6ff3b', '#ffd23f'], '#2ef2ff', '#0d0d14', 'Hot pink, cyan, acid green and sign yellow on a dark street'),
  theme('candy', 'Candy', ['#e8569a', '#9b5de5', '#f15bb5', '#00a6a6'], '#58b8f0', '#fff5fb', 'Bubble-gum, grape, raspberry and mint with sky blue on white'),
  theme('sketch', 'Pencil sketch', ['#2b2b2b', '#4a4a4a', '#5b3a29', '#2f3e57'], '#8c8c8c', '#efeae0', 'Graphite, soft pencil, sepia and blue pencil with grey on drawing paper'),
  theme('arctic', 'Arctic', ['#2c4a6e', '#4f7cac', '#1b2a41', '#6b5b95'], '#8fd3e8', '#f4f8fb', 'Glacier, frost, polar night and aurora violet with ice on snow'),
  theme('jungle', 'Jungle', ['#145a32', '#2d6a4f', '#d00000', '#3a0ca3'], '#f4c430', '#f2f0e1', 'Leaf, canopy, parrot red and orchid with toucan yellow'),
]

/** The palette these colours come from and which of its brush colours is on, or null. */
export function themeOf(c: Colours): { theme: Theme; k: number } | null {
  for (const t of THEMES) {
    if (t.bg !== c.bg.toLowerCase() || t.paper !== c.paper.toLowerCase()) continue
    const k = t.brushes.indexOf(c.fg.toLowerCase())
    if (k >= 0) return { theme: t, k }
  }
  return null
}

const coloursOf = (t: Theme, k: number): Colours => ({ fg: t.brushes[k % t.brushes.length], bg: t.bg, paper: t.paper })

/** Clicking a palette: its first brush colour, or the next one if the palette is already on. */
export function clickTheme(t: Theme, now: Colours): Colours {
  const at = themeOf(now)
  return coloursOf(t, at && at.theme.id === t.id ? at.k + 1 : 0)
}

/** Shuffle: how long each palette shows before the next one. */
export const SHUFFLE_MS = 3000

/** Shuffle's next step: the palette's next brush colour, then the next palette. */
export function nextColours(now: Colours): Colours {
  const at = themeOf(now)
  if (!at) return coloursOf(THEMES[0], 0)
  if (at.k + 1 < at.theme.brushes.length) return coloursOf(at.theme, at.k + 1)
  return coloursOf(THEMES[(THEMES.indexOf(at.theme) + 1) % THEMES.length], 0)
}

/** A random harmonious theme: two hues 120-180° apart, light or dark paper. */
export function randomTheme(seed: number): Theme {
  const r = (k: number) => { const x = Math.sin(seed * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x) }
  const h = r(1) * 360, h2 = (h + 120 + r(2) * 60) % 360
  const dark = r(3) < 0.35
  const hsl = (H: number, S: number, L: number) => {
    const a = S * Math.min(L, 1 - L)
    const f = (n: number) => { const k = (n + H / 30) % 12; return L - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)) }
    return '#' + [f(0), f(8), f(4)].map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('')
  }
  return {
    id: 'random', name: 'Surprise', hint: 'A random colour pair', brushes: [],
    fg: hsl(h, 0.55 + r(4) * 0.3, dark ? 0.65 : 0.3),
    bg: hsl(h2, 0.5 + r(5) * 0.4, dark ? 0.45 : 0.6),
    paper: dark ? hsl(h, 0.25, 0.08) : hsl(h2, 0.3, 0.95),
  }
}
