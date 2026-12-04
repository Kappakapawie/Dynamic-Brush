/**
 * Colour themes: one click sets the brush colour (Photoshop foreground), the second colour
 * (background, used by colour mixing, the test strip and the second stroke) and the paper.
 */
export type Theme = { id: string; name: string; fg: string; bg: string; paper: string; hint: string }

export const THEMES: Theme[] = [
  { id: 'ink', name: 'Ink & paper', fg: '#1f1d24', bg: '#c4553f', paper: '#f6f1e7', hint: 'Near-black ink and brick red on warm paper' },
  { id: 'nature', name: 'Nature', fg: '#3f5a2a', bg: '#9a6a34', paper: '#f1ecdc', hint: 'Moss green and bark brown on linen' },
  { id: 'forest', name: 'Forest night', fg: '#9ccf7a', bg: '#2f6b4f', paper: '#111a16', hint: 'Fern green and pine on a dark forest floor' },
  { id: 'space', name: 'Space', fg: '#e0559b', bg: '#6a5cff', paper: '#12142a', hint: 'Nebula pink and violet on the night sky' },
  { id: 'beach', name: 'Beach', fg: '#1f7a8c', bg: '#f08a5d', paper: '#fbf3e4', hint: 'Ocean teal and coral on sand' },
  { id: 'ocean', name: 'Deep ocean', fg: '#0b3954', bg: '#2bb3a3', paper: '#e8f1f2', hint: 'Deep blue and lagoon on sea foam' },
  { id: 'autumn', name: 'Autumn', fg: '#a6401f', bg: '#e2a63b', paper: '#f6efe3', hint: 'Rust and gold leaves on cream' },
  { id: 'desert', name: 'Desert', fg: '#7a3b22', bg: '#e9b872', paper: '#fdf6e9', hint: 'Red rock and dune on bleached sand' },
  { id: 'fire', name: 'Fire', fg: '#ffb400', bg: '#c81d11', paper: '#1a0f0a', hint: 'Flame yellow and ember red on soot' },
  { id: 'neon', name: 'Neon city', fg: '#ff2e88', bg: '#2ef2ff', paper: '#0d0d14', hint: 'Hot pink and cyan on a dark street' },
  { id: 'candy', name: 'Candy', fg: '#e8569a', bg: '#58b8f0', paper: '#fff5fb', hint: 'Bubble-gum pink and sky blue on white' },
  { id: 'sketch', name: 'Pencil sketch', fg: '#2b2b2b', bg: '#8c8c8c', paper: '#efeae0', hint: 'Graphite greys on drawing paper' },
  { id: 'arctic', name: 'Arctic', fg: '#2c4a6e', bg: '#8fd3e8', paper: '#f4f8fb', hint: 'Glacier blue and ice on snow' },
  { id: 'jungle', name: 'Jungle', fg: '#145a32', bg: '#f4c430', paper: '#f2f0e1', hint: 'Deep leaf green and toucan yellow' },
]

/** Shuffle: how long each palette shows before the next one. */
export const SHUFFLE_MS = 3000

/** The theme after the current colours (the first one if they match none). */
export function nextTheme(fg: string, bg: string, paper: string): Theme {
  const i = THEMES.findIndex((t) => t.fg === fg.toLowerCase() && t.bg === bg.toLowerCase() && t.paper === paper.toLowerCase())
  return THEMES[(i + 1) % THEMES.length]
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
    id: 'random', name: 'Surprise', hint: 'A random colour pair',
    fg: hsl(h, 0.55 + r(4) * 0.3, dark ? 0.65 : 0.3),
    bg: hsl(h2, 0.5 + r(5) * 0.4, dark ? 0.45 : 0.6),
    paper: dark ? hsl(h, 0.25, 0.08) : hsl(h2, 0.3, 0.95),
  }
}
