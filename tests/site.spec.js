import { test, expect } from '@playwright/test'

test('the full-width palletizer stays still with reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  const canvas = page.locator('canvas')
  await expect(canvas).toBeVisible()
  await expect(canvas).toHaveAccessibleName(/COBOTTA PRO 900 stacking cartons/)
  await expect(page.locator('#toggle')).toHaveAccessibleName('Play animation')
  const { x, width, y, height } = await canvas.boundingBox()
  expect(x).toBe(0)
  expect(width).toBe(page.viewportSize().width)
  const title = await page.locator('h1').boundingBox()
  expect(title.y).toBeGreaterThan(y)
  expect(title.y + title.height).toBeLessThan(y + height)
  const still = await canvas.screenshot()
  await page.mouse.move(width - 5, y + height - 10)
  expect((await canvas.screenshot()).equals(still)).toBe(true)
})

test('the foreground follows the mouse and pausing freezes both camera and arm', async ({ page }) => {
  await page.goto('/')
  const canvas = page.locator('canvas')
  await expect(canvas).toBeVisible()
  const { width, height, y } = await canvas.boundingBox()
  // Only the fixed pallet and grid appear in this strip, below the moving cartons.
  const foreground = () => page.screenshot({
    clip: { x: width * 0.68, y: y + height * 0.86, width: width * 0.18, height: height * 0.09 },
  })
  const first = await canvas.screenshot()
  await expect.poll(async () => (await canvas.screenshot()).equals(first)).toBe(false)
  const start = await foreground()
  await page.mouse.move(15, y + 10)
  await expect.poll(async () => (await foreground()).equals(start)).toBe(false)
  await page.locator('#toggle').click()
  await expect(page.locator('#toggle')).toHaveAccessibleName('Play animation')
  await page.mouse.move(width / 2, y + height / 2)
  const paused = await canvas.screenshot()
  await page.mouse.move(10, 5)
  expect((await canvas.screenshot()).equals(paused)).toBe(true)
  await page.locator('#toggle').click()
  await expect.poll(async () => (await canvas.screenshot()).equals(paused)).toBe(false)
})

test('mobile navigation and install examples', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/')
  await expect(page.getByRole('link', { name: 'Demos', exact: true })).toHaveAttribute(
    'href', 'https://demos.vegam.fyi/',
  )
  await expect(page.getByRole('link', { name: 'Try palletizing' })).toHaveAttribute(
    'href', 'https://demos.vegam.fyi/palletizing/',
  )
  await page.getByText('Get started', { exact: true }).first().click()
  await expect(page).toHaveURL(/#start$/)
  for (const [binding, command, registry] of [
    ['Python', 'uv pip install pyvegam', 'PyPI'],
    ['Rust', 'cargo add vegam', 'crates.io'],
  ]) {
    await page.getByRole('button', { name: binding, exact: true }).click()
    await expect(page.locator('code')).toContainText(command)
    await page.locator('#copy').click()
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain(command)
    await expect(page.locator('#copy-status')).toHaveText('Copied to clipboard')
    await expect(page.locator('#guide')).toContainText(registry)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375)
  }
})

test('the static palletizer remains usable without WebGL', async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null
  })
  const models = []
  page.on('request', (request) => {
    if (request.url().endsWith('.glb')) models.push(request.url())
  })
  await page.goto('/')
  await expect(page.locator('#toggle')).toBeHidden()
  await expect(page.locator('#poster')).toBeVisible()
  await expect.poll(() => page.locator('#poster').evaluate((p) => p.naturalWidth)).toBeGreaterThan(0)
  await page.waitForLoadState('networkidle')
  expect(models).toEqual([])
})

test('theme follows the system and remembers a manual override', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' })
  await page.goto('/')
  const root = page.locator('html')
  await expect(root).toHaveAttribute('data-theme', 'dark')
  await page.getByRole('button', { name: 'Switch to light theme' }).click()
  await expect(root).toHaveAttribute('data-theme', 'light')
  await page.reload()
  await expect(root).toHaveAttribute('data-theme', 'light')
  await expect(page.locator('#theme')).toHaveAccessibleName('Switch to dark theme')
})

test('the benchmark updates both median times and speedups for the chosen grid', async ({ page }) => {
  await page.goto('/')
  const grid = page.getByRole('slider', { name: 'Grid points' })
  const parameterizer = page.getByLabel('Parameterizer')
  await expect(parameterizer).toHaveValue('constant')
  await expect(page.locator('#output-name')).toHaveText('constant-acceleration')
  await expect(grid).toHaveAttribute('aria-valuetext', '321 grid points')
  await expect(page.locator('#bars span')).toHaveText(['0.199 ms', '0.307 ms', '0.439 ms', '3.107 ms'])
  await expect(page.locator('#performance strong')).toHaveText(['2.21× faster', '15.65× faster'])
  await expect(page.getByRole('link', { name: 'TOPPRA C++ (patched)' })).toHaveAttribute(
    'href', 'https://github.com/hashb/toppra/pull/5',
  )
  await parameterizer.selectOption('cubic')
  await expect(page.locator('#output-name')).toHaveText('cubic-spline')
  await expect(page.locator('#bars span')).toHaveText(['0.220 ms', '0.337 ms', '20.110 ms', '2.573 ms'])
  await expect(page.locator('#performance strong')).toHaveText(['91.43× faster', '11.70× faster'])
  await grid.press('End')
  await expect(page.locator('#points')).toHaveText('801')
  await expect(page.locator('#timings output')).toHaveText('801')
  await expect(page.locator('#bars span')).toHaveText(['0.506 ms', '0.762 ms', '302.521 ms', '6.317 ms'])
  await expect(page.locator('#performance strong')).toHaveText(['598.39× faster', '12.49× faster'])
  await parameterizer.selectOption('constant')
  await expect(page.locator('#output-name')).toHaveText('constant-acceleration')
  await expect(page.locator('#bars span')).toHaveText(['0.392 ms', '0.640 ms', '0.806 ms', '6.695 ms'])
  await expect(page.locator('#performance strong')).toHaveText(['2.05× faster', '17.08× faster'])
})

test('application cards link to six distinct vegam demos', async ({ page }) => {
  await page.goto('/')
  const cards = page.locator('#applications .card')
  await expect(cards).toHaveCount(6)
  const links = await cards.evaluateAll((items) => items.map((item) => item.href))
  expect(new Set(links).size).toBe(6)
  for (const link of links) expect(link).toMatch(/^https:\/\/demos\.vegam\.fyi\/[a-z-]+\/$/)
})
