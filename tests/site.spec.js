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
    const url = request.url()
    if (url.endsWith('.glb') || url.endsWith('.wasm')) models.push(url)
  })
  await page.goto('/')
  await expect(page.locator('#toggle')).toBeHidden()
  await expect(page.locator('#planners')).toBeHidden()
  await expect(page.locator('#telemetry')).toBeHidden()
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

test('the benchmark shows the median times and speedups', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('#bars .order.second .bar')).toHaveText([
    'vegam TOPPRA0.119 ms',
    'TOPPRA C++ (patched)0.208 ms',
    'TOPPRA C++0.282 ms',
    'TOPPRA Python3.365 ms',
  ])
  await expect(page.locator('#bars .order.third .bar')).toHaveText(['vegam TOPPRA30.515 ms', 'vegam zuegig1.188 ms'])
  await expect(page.locator('#bars .rail')).toHaveText(['2nd order no jerk limit', '3rd order limits jerk'])
  await expect(page.locator('#performance strong')).toHaveText(['2.36× faster', '28.20× faster'])
  await expect(page.getByRole('link', { name: 'TOPPRA C++ (patched)' })).toHaveAttribute(
    'href', 'https://github.com/hashb/toppra/pull/5',
  )
})

test('the page shows the install command and benchmark without scripts', async ({ page, browser }) => {
  await page.goto('/')
  const bars = await page.locator('#bars .bar').evaluateAll((rows) =>
    rows.map((row) => [row.firstChild.textContent, row.lastChild.textContent]))
  const context = await browser.newContext({ javaScriptEnabled: false })
  const plain = await context.newPage()
  await plain.goto('/')
  await expect(plain.locator('#start code')).toHaveText('uv pip install pyvegam')
  await expect(plain.locator('#start noscript strong')).toHaveText('cargo add vegam')
  await expect(plain.locator('#guide')).toHaveAttribute('href', 'https://pypi.org/project/pyvegam/')
  await expect(plain.locator('#copy')).toBeHidden()
  await expect(plain.locator('#timings')).toBeHidden()
  const table = plain.locator('#performance table')
  await expect(table).toBeVisible()
  const rows = await table.locator('tbody tr').evaluateAll((items) =>
    items.map((row) => [row.cells[0].textContent, row.cells[2].textContent]))
  expect(rows).toEqual(bars)
  await context.close()
})

test('application cards link to six distinct vegam demos', async ({ page }) => {
  await page.goto('/')
  const cards = page.locator('#applications .card')
  await expect(cards).toHaveCount(6)
  const links = await cards.evaluateAll((items) => items.map((item) => item.href))
  expect(new Set(links).size).toBe(6)
  for (const link of links) expect(link).toMatch(/^https:\/\/demos\.vegam\.fyi\/[a-z-]+\/$/)
})

test('desktop header shows live joint telemetry plots with switchable joint tabs', async ({ page }) => {
  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 1280, height: 720 },
  ]) {
    await page.setViewportSize(viewport)
    await page.goto('/')
    const telemetry = page.locator('#telemetry')
    await expect(telemetry).toBeVisible()
    const tabs = telemetry.getByRole('tab')
    await expect(tabs).toHaveCount(6)
    await expect(tabs).toHaveText(['J1', 'J2', 'J3', 'J4', 'J5', 'J6'])
    await expect(telemetry.locator('.telemetry-label')).toHaveText([
      'Position rad',
      'Velocity rad/s',
      'Accel rad/s²',
      'Jerk rad/s³',
    ])
    await expect(telemetry.locator('.telemetry-time span')).toHaveText(['−5s', '−2.5s', '0s'])
    await expect(telemetry.locator('.telemetry-limit')).toHaveCount(6)
    await expect(telemetry.locator('#telemetry-solve')).toHaveText(/^\d+\.\d ms$/)

    const heroBox = await page.locator('.hero').boundingBox()
    const telBox = await telemetry.boundingBox()
    const introBox = await page.locator('.intro').boundingBox()
    const toggleBox = await page.locator('#toggle').boundingBox()
    expect(telBox.x).toBeGreaterThanOrEqual(introBox.x + introBox.width + 12)
    expect(telBox.y).toBeGreaterThanOrEqual(heroBox.y)
    expect(telBox.x + telBox.width).toBeLessThanOrEqual(viewport.width)
    expect(telBox.y + telBox.height).toBeLessThanOrEqual(toggleBox.y - 12)

    const traces = telemetry.locator('.telemetry-trace')
    await expect(traces).toHaveCount(4)
    const initial = await traces.evaluateAll((nodes) => nodes.map((n) => n.getAttribute('d')))
    for (const d of initial) expect(d).toMatch(/^M[\d.-]+ [\d.-]+L/)

    await expect
      .poll(async () => (await traces.evaluateAll((nodes) => nodes.map((n) => n.getAttribute('d'))))[0])
      .not.toBe(initial[0])

    if (viewport.width === 1440) {
      const j1Trace = await traces.first().getAttribute('d')
      await telemetry.getByRole('tab', { name: /J2/ }).click()
      await expect(telemetry.getByRole('tab', { name: /J2/ })).toHaveAttribute('aria-selected', 'true')
      const j2Trace = await traces.first().getAttribute('d')
      expect(j2Trace).not.toBe(j1Trace)

      await telemetry.getByRole('tab', { name: /J2/ }).press('ArrowRight')
      await expect(telemetry.getByRole('tab', { name: /J3/ })).toHaveAttribute('aria-selected', 'true')
      await telemetry.getByRole('tab', { name: /J3/ }).press('ArrowLeft')
      await expect(telemetry.getByRole('tab', { name: /J2/ })).toHaveAttribute('aria-selected', 'true')

      await telemetry.getByRole('tab', { name: /J4/ }).click()
      await expect(telemetry.locator('.telemetry-value')).toHaveText(['0.00', '0.00', '0.00', '0.0'])

      await telemetry.getByRole('tab', { name: /J6/ }).click()
      await expect(telemetry.getByRole('tab', { name: /J6/ })).toHaveAttribute('aria-selected', 'true')

      await page.locator('#toggle').click()
      await expect(page.locator('#toggle')).toHaveAccessibleName('Play animation')
      const pausedD = await traces.evaluateAll((nodes) => nodes.map((n) => n.getAttribute('d')))
      await page.waitForTimeout(300)
      await page.mouse.move(300, 300)
      const afterWaitD = await traces.evaluateAll((nodes) => nodes.map((n) => n.getAttribute('d')))
      expect(afterWaitD).toEqual(pausedD)

      await telemetry.getByRole('tab', { name: /J1/ }).click()
      const j1PausedD = await traces.first().getAttribute('d')
      expect(j1PausedD).not.toBe(pausedD[0])
    }
  }
})

test('telemetry hides when there is not enough space', async ({ page }) => {
  const telemetry = page.locator('#telemetry')
  for (const viewport of [
    { width: 1024, height: 768 },
    { width: 1200, height: 800 },
    { width: 375, height: 812 },
  ]) {
    await page.setViewportSize(viewport)
    await page.goto('/')
    await expect(page.locator('canvas')).toBeVisible()
    await expect(telemetry).toBeHidden()
  }

  await page.setViewportSize({ width: 1440, height: 900 })
  await expect(telemetry).toBeVisible()
  await page.setViewportSize({ width: 1100, height: 800 })
  await expect(telemetry).toBeHidden()
  await page.setViewportSize({ width: 1440, height: 900 })
  await expect(telemetry).toBeVisible()
  const d = await telemetry.locator('.telemetry-trace').first().getAttribute('d')
  expect(d).toMatch(/^M[\d.-]+ [\d.-]+L/)
})

test('the hero switches between TOPPRA3 and zuegig', async ({ page }) => {
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'warning' && message.text().includes('palletizer')) errors.push(message.text())
  })
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  const planners = page.getByRole('group', { name: 'Planner' })
  const toppra3 = planners.getByRole('button', { name: 'TOPPRA3' })
  const zuegig = planners.getByRole('button', { name: 'zuegig' })
  const engine = page.locator('.telemetry-engine')
  await expect(toppra3).toHaveAttribute('aria-pressed', 'true')
  await expect(engine).toHaveText('vegam TOPPRA3 · live')
  await zuegig.click()
  await expect(zuegig).toHaveAttribute('aria-pressed', 'true')
  await expect(toppra3).toHaveAttribute('aria-pressed', 'false')
  await expect(page).toHaveURL(/\?planner=zuegig$/)
  // The arm finishes the current move first
  await expect(engine).toHaveText('vegam zuegig · live', { timeout: 20_000 })
  await page.reload()
  await expect(zuegig).toHaveAttribute('aria-pressed', 'true')
  await expect(engine).toHaveText('vegam zuegig · live')
  await toppra3.click()
  await expect(page).not.toHaveURL(/planner/)
  await expect(engine).toHaveText('vegam TOPPRA3 · live', { timeout: 20_000 })
  expect(errors).toEqual([])
})

test('the planner switch stays clear of the other controls', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  for (const width of [1440, 1024, 768, 375, 320]) {
    await page.setViewportSize({ width, height: 800 })
    await page.goto('/')
    const planners = page.locator('#planners')
    await expect(planners).toBeVisible()
    const box = await planners.boundingBox()
    const toggle = await page.locator('#toggle').boundingBox()
    const intro = await page.locator('.intro').boundingBox()
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(width)
    expect(box.x + box.width <= toggle.x || box.x >= toggle.x + toggle.width).toBe(true)
    expect(box.x >= intro.x + intro.width || box.y >= intro.y + intro.height).toBe(true)
  }
})
