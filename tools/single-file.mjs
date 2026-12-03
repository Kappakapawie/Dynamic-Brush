// Inlines the Vite build (dist/) into one HTML file that opens straight from disk.
// Run: npm run single  (builds first)
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
let html = readFileSync('dist/index.html', 'utf8')
const js = html.match(/<script type="module" crossorigin src="\.\/([^"]+)"><\/script>/)
const css = html.match(/<link rel="stylesheet" crossorigin href="\.\/([^"]+)">/)
html = html.replace(js[0], '').replace(css[0], `<style>${readFileSync(`dist/${css[1]}`, 'utf8')}</style>`).replace(/<link rel="icon"[^>]+>\n?/, '')
const code = readFileSync(`dist/${js[1]}`, 'utf8').replaceAll('</script', '<\\/script')
html = html.replace('</body>', () => `<script type="module">${code}</script>\n</body>`)
mkdirSync('release', { recursive: true })
writeFileSync('release/dynamic-brush.html', html)
console.log('wrote release/dynamic-brush.html')
