import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

const SIZES = [
  { name: 'small phone', width: 390, height: 640, touch: true },
  { name: 'phone', width: 390, height: 844, touch: true },
  { name: 'desktop', width: 1280, height: 800, touch: false },
]
// Colours really on the canvas: an empty chart must fail.
const inks = (page: Page, id: string) =>
  page.locator(`${id} canvas`).evaluate((c: HTMLCanvasElement) => {
    const data = c.getContext('2d')?.getImageData(0, 0, c.width, c.height).data ?? []
    const seen = new Map<string, number>()
    for (let i = 0; i < data.length; i += 4) { const k = `${data[i]},${data[i + 1]},${data[i + 2]}`; seen.set(k, (seen.get(k) ?? 0) + 1) }
    return { price: seen.get('23,70,184') ?? 0, you: seen.get('163,74,0') ?? 0 }
  })
const drawn = async (page: Page, id = '#chart') => { const { price, you } = await inks(page, id); return price > 100 && you > 100 }
const noScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollHeight <= innerHeight && document.documentElement.scrollWidth <= innerWidth)

async function open(page: Page, query = '', taught = true): Promise<string[]> {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  if (taught) await page.addInitScript(() => localStorage.setItem('sixty.taught', '1'))
  await page.goto(`./${query}`)
  await page.waitForSelector('body[data-ready]')
  return errors
}

for (const { name, width, height, touch } of SIZES) {
  test(`a whole minute on a ${name}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, locale: 'fr-FR' })
    const page = await context.newPage()
    const errors = await open(page)
    await page.click('#play')
    await expect(page.locator('#brief')).toBeVisible()
    expect(await noScroll(page)).toBe(true)
    await page.click('#start')
    if (touch) {
      await page.tap('#wider')
      await page.tap('#tighter')
      await page.tap('#higher')
      await page.tap('#centre')
      await expect(page.locator('#centre')).toBeHidden()
    } else {
      await page.keyboard.press('ArrowRight')
      await page.keyboard.press('ArrowUp')
      const box = await page.locator('#chart').boundingBox()
      if (!box) throw new Error('no chart')
      await page.mouse.move(box.x + 300, box.y + 200)
      await page.mouse.down()
      await page.mouse.move(box.x + 370, box.y + 160, { steps: 5 })
      await page.mouse.up()
      await page.mouse.wheel(0, -120)
    }
    await page.waitForTimeout(2000)
    expect(await noScroll(page)).toBe(true)
    expect(await drawn(page)).toBe(true)
    await expect(page.locator('a[href*="tradingview"]')).toHaveCount(0)
    if (process.env.SHOTS) { await page.waitForTimeout(9000); await page.screenshot({ path: `${process.env.SHOTS}/game-${width}-${height}.png` }) }
    await expect(page.locator('#verdict')).toBeVisible({ timeout: 70_000 })
    for (const line of await page.locator('summary').all()) await line.click()
    await expect(page.locator('#board li')).toHaveCount(8)
    if (await page.locator('#replay').isVisible()) await expect.poll(() => drawn(page, '#replay')).toBe(true)
    await page.click('#rerun')
    await expect(page.locator('#rerun-out li').first()).toContainText('même empreinte')
    await expect(page.locator('#end .back')).toHaveAttribute('href', 'https://www.ahmedberrada.com/fr')
    await expect(page.locator('#print')).toHaveText(/^[0-9a-f]{16}$/)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/end-${width}-${height}.png`, fullPage: true })
    const audit = await new AxeBuilder({ page }).analyze()
    expect(audit.violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([])
    const before = Date.now()
    await page.click('#again')
    await expect(page.locator('#time')).toHaveText('60 s')
    expect(Date.now() - before).toBeLessThan(1000)
    expect(errors).toEqual([])
    await context.close()
  })
}

test('the lesson stops at every idea, then opens the game', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 640 }, hasTouch: true, isMobile: true, locale: 'fr-FR' })
  const page = await context.newPage()
  const errors = await open(page, '', false)
  await page.tap('#play')
  const seen: string[] = []
  for (;;) {
    await expect(page.locator('#lesson-next:enabled, button.wanted').first()).toBeVisible({ timeout: 15_000 })
    // The card must never cover what it explains.
    const [card, stage] = [await page.locator('#lesson').boundingBox(), await page.locator('#chart').boundingBox()]
    expect(card && stage && card.y + card.height <= stage.y + 1 && stage.height > 220).toBe(true)
    expect(await noScroll(page)).toBe(true)
    seen.push((await page.locator('#lesson-text').textContent()) ?? '')
    const last = await page.locator('#lesson-skip').isHidden()
    const audit = await new AxeBuilder({ page }).analyze()
    expect(audit.violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([])
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/lesson-${seen.length}.png` })
    const wanted = page.locator('button.wanted')
    expect(await page.evaluate(() => scrollX + scrollY)).toBe(0)
    if (await wanted.count()) {
      for (let i = 0; i < 12 && (await wanted.count()); i++) await wanted.tap({ timeout: 1000 }).catch(() => undefined)
    } else await page.tap('#lesson-next')
    if (last) break
    await expect(page.locator('#lesson-text')).not.toHaveText(seen.at(-1) ?? '', { timeout: 15_000 })
  }
  expect(seen).toHaveLength(5)
  await expect(page.locator('#brief')).toBeVisible()
  expect(await noScroll(page)).toBe(true)
  expect(await page.locator('#brief').evaluate((el) => el.scrollHeight <= el.clientHeight + 1)).toBe(true)
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/brief.png` })
  expect(errors).toEqual([])
  await context.close()
})

test('home page: both languages, no accessibility fault', async ({ page }) => {
  await open(page)
  await expect(page.locator('#home h1')).toContainText('soixante secondes')
  expect((await new AxeBuilder({ page }).analyze()).violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([])
  await page.locator('#home [data-lang-toggle]').click()
  await expect(page.locator('#home h1')).toContainText('sixty seconds')
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await page.reload()
  await expect(page.locator('#home h1')).toContainText('sixty seconds')
})

test('a challenge opens the same minute, a damaged link opens a normal one', async ({ page }) => {
  await open(page, '?v=3&m=35&s=48')
  await page.click('#play')
  await expect(page.locator('#challenge')).toContainText('+48')
  await open(page, '?v=99&m=35&s=48')
  await page.click('#play')
  await expect(page.locator('#challenge')).toContainText('règles')
})

test('pausing stops the clock', async ({ page }) => {
  await open(page)
  await page.click('#play')
  await page.click('#start')
  await page.waitForTimeout(1500)
  await page.keyboard.press('Escape')
  const time = await page.locator('#time').textContent()
  await page.waitForTimeout(1500)
  expect(await page.locator('#time').textContent()).toBe(time)
  await page.click('#resume')
  await expect(page.locator('#time')).not.toHaveText(time ?? '')
})

test('this browser finds the trades g++ found, in every game', async ({ page }) => {
  const errors = await open(page)
  await page.click('#verify')
  await expect(page.locator('#verify-out')).toContainText('400', { timeout: 60_000 })
  await expect(page.locator('#verify')).toBeEnabled({ timeout: 60_000 })
  await expect(page.locator('#verify-out')).toHaveText(/^400 .* 400/)
  expect(errors).toEqual([])
})

test('leads back to the portfolio in the language of the page', async ({ page }) => {
  await open(page)
  await expect(page.locator('#home .back')).toHaveAttribute('href', 'https://www.ahmedberrada.com/fr')
  await page.locator('#home [data-lang-toggle]').click()
  await expect(page.locator('#home .back')).toHaveAttribute('href', 'https://www.ahmedberrada.com/')
})

for (const [width, height] of [[667, 375], [844, 340]] as const)
  test(`a phone held sideways, ${width} by ${height}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true, locale: 'fr-FR' })
    const page = await context.newPage()
    await open(page, '', false)
    await page.tap('#play')
    await expect(page.locator('#lesson-next')).toBeEnabled({ timeout: 10_000 })
    expect(await noScroll(page)).toBe(true)
    expect(await drawn(page)).toBe(true)
    const pad = await page.locator('.pad').boundingBox()
    const card = await page.locator('#lesson').boundingBox()
    expect(pad && card && card.y + card.height <= pad.y + 1 && pad.y + pad.height <= height + 1).toBe(true)
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/sideways-${width}.png` })
    await page.tap('#lesson-skip')
    await page.tap('#start')
    await page.waitForTimeout(2500)
    expect(await drawn(page)).toBe(true)
    expect(await noScroll(page)).toBe(true)
    const hold = await page.locator('#hold').boundingBox()
    expect(hold && hold.x + hold.width <= width && hold.y >= 0).toBe(true)
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/sideways-game-${width}.png` })
    await context.close()
  })

test('says so when the check cannot start, and works on the next try', async ({ page }) => {
  await open(page)
  await page.route('**/fingerprints.txt', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html>' }))
  await page.click('#verify')
  await expect(page.locator('#verify-out')).toContainText('pas pu')
  await expect(page.locator('#verify')).toBeEnabled()
  await page.unroute('**/fingerprints.txt')
  await page.click('#verify')
  await expect(page.locator('#verify-out')).toHaveText(/^400 .* 400/, { timeout: 60_000 })
  await page.locator('#home [data-lang-toggle]').click()
  await expect(page.locator('#verify-out')).toContainText('identical')
})

// What a host with a strict policy must allow. Without wasm-unsafe-eval nothing starts.
test('runs under a strict content policy', async ({ page }) => {
  await page.route(/\/(\?.*)?$/, async (r) => {
    const reply = await r.fetch()
    await r.fulfill({ response: reply, headers: { ...reply.headers(), 'content-security-policy': "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'self'" } })
  })
  const errors = await open(page)
  await page.click('#verify')
  await expect(page.locator('#verify-out')).toHaveText(/^400 .* 400/, { timeout: 60_000 })
  expect(errors).toEqual([])
})
