import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

const SIZES = [
  { name: 'small phone', width: 390, height: 640, touch: true },
  { name: 'phone', width: 390, height: 844, touch: true },
  { name: 'desktop', width: 1280, height: 800, touch: false },
]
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
    await expect(page.locator('#chart a[href*="tradingview.com"]')).toHaveCount(1)
    await expect(page.locator('.credit a')).toBeVisible()
    if (process.env.SHOTS) { await page.waitForTimeout(9000); await page.screenshot({ path: `${process.env.SHOTS}/game-${width}-${height}.png` }) }
    await expect(page.locator('#verdict')).toBeVisible({ timeout: 70_000 })
    await expect(page.locator('#board li')).toHaveCount(8)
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
    await expect(page.locator('#lesson-next:enabled, .pad button.wanted').first()).toBeVisible({ timeout: 15_000 })
    // The card must never cover what it explains.
    const [card, stage] = [await page.locator('#lesson').boundingBox(), await page.locator('#chart').boundingBox()]
    expect(card && stage && card.y + card.height <= stage.y + 1 && stage.height > 220).toBe(true)
    expect(await noScroll(page)).toBe(true)
    seen.push((await page.locator('#lesson-text').textContent()) ?? '')
    const last = await page.locator('#lesson-skip').isHidden()
    const audit = await new AxeBuilder({ page }).analyze()
    expect(audit.violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([])
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/lesson-${seen.length}.png` })
    const wanted = page.locator('.pad button.wanted')
    if (await wanted.count()) {
      for (let i = 0; i < 12 && (await wanted.count()); i++) await wanted.tap({ timeout: 1000 }).catch(() => undefined)
    } else await page.tap('#lesson-next')
    if (last) break
    await expect(page.locator('#lesson-text')).not.toHaveText(seen.at(-1) ?? '', { timeout: 15_000 })
  }
  expect(seen).toHaveLength(12)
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
  await open(page, '?v=2&m=35&s=48')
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
