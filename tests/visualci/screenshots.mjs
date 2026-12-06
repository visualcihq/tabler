// Screenshots of the docs' component pages for VisualCI.
//
// Serves the built docs, then takes a full-page screenshot of each component
// page below in light and dark mode into $VISUALCI_OUT. Requests to other hosts
// (search, analytics) are blocked, so every run sees the same page.
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '../..')
const { chromium } = createRequire(path.join(root, 'screenshots/package.json'))('playwright')

const site = [path.join(root, 'docs/dist'), path.join(root, 'docs/.vercel/output/static')].find((dir) =>
  existsSync(path.join(dir, 'ui')),
)
if (!site) throw new Error('No built docs found: run the docs build first')
const out = path.resolve(process.env.VISUALCI_OUT ?? 'visualci-out')

const PAGES = [
  'accordion', 'alert', 'avatar', 'badge', 'banner', 'breadcrumb', 'button',
  'code-block', 'divider', 'dropdown', 'empty', 'list-group', 'pagination', 'progress',
  'progress-step', 'ribbon', 'segmented-control', 'spinner', 'star-rating', 'status', 'step',
  'table', 'tag', 'timeline', 'toggler', 'tracking', 'trending',
]

const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.json': 'application/json' }

function resolve(urlPath) {
  const clean = decodeURIComponent(urlPath.split('?')[0])
  for (const candidate of [clean, path.join(clean, 'index.html'), `${clean.replace(/\/$/, '')}.html`]) {
    const file = path.join(site, candidate)
    if (file.startsWith(site) && existsSync(file) && statSync(file).isFile()) return file
  }
  return null
}

const server = createServer((req, res) => {
  const file = resolve(req.url)
  if (!file) return res.writeHead(404).end()
  res.writeHead(200, { 'content-type': types[path.extname(file)] ?? 'application/octet-stream' })
  res.end(readFileSync(file))
})
await new Promise((ready) => server.listen(0, '127.0.0.1', ready))
const base = `http://127.0.0.1:${server.address().port}`

mkdirSync(out, { recursive: true })
const browser = await chromium.launch()
for (const scheme of ['light', 'dark']) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, colorScheme: scheme, reducedMotion: 'reduce' })
  await context.route('**/*', (route) => (route.request().url().startsWith(base) ? route.continue() : route.abort()))
  const page = await context.newPage()
  for (const name of PAGES) {
    await page.goto(`${base}/ui/components/${name}`, { waitUntil: 'networkidle' })
    await page.evaluate(async () => {
      for (const img of document.images) img.loading = 'eager'
      await Promise.all([...document.images].map((img) => img.decode().catch(() => {})))
      await document.fonts.ready
    })
    await page.waitForTimeout(300)
    await page.screenshot({ path: path.join(out, `${name}-${scheme}.png`), fullPage: true, animations: 'disabled' })
    console.log(`  ✓ ${name}-${scheme}.png`)
  }
  await context.close()
}
await browser.close()
server.close()
