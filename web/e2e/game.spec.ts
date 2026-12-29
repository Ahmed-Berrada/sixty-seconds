import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

const SIZES = [
  { name: 'small phone', width: 390, height: 640, touch: true },
  { name: 'phone', width: 390, height: 844, touch: true },
  { name: 'desktop', width: 1280, height: 800, touch: false },
]
// Really drawn: ink for the price and people, the lane between the two prices.
// The lane needs both prices: it may be absent from a past moment at the limit.
const drawn = (page: Page, id = '#chart', white = 1000) =>
  page.locator(`${id} canvas`).evaluate((c: HTMLCanvasElement, white) => {
    const css = getComputedStyle(document.documentElement)
    // The browser spells the colour out: the build shortens #ffffff to #fff.
    const [inkIs, laneIs] = ['--ink', '--lane'].map((name) => {
      const el = document.body.appendChild(document.createElement('i'))
      el.style.color = css.getPropertyValue(name)
      const rgb = getComputedStyle(el).color.match(/\d+/g)?.map(Number) ?? []
      el.remove()
      return rgb
    }) as [number[], number[]]
    const is = (i: number, colour: number[]) => data[i] === colour[0] && data[i + 1] === colour[1] && data[i + 2] === colour[2]
    const data = c.getContext('2d')?.getImageData(0, 0, c.width, c.height).data ?? []
    let [ink, lane] = [0, 0]
    for (let i = 0; i < data.length; i += 4) {
      if (is(i, inkIs)) ink++
      else if (is(i, laneIs)) lane++
    }
    return ink > 300 && lane >= white
  }, white)
const faults = async (page: Page) => (await new AxeBuilder({ page }).analyze()).violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)
const screen = (page: Page, name: string) => expect(page.locator('body')).toHaveAttribute('data-screen', name)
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
    const on = (id: string) => expect(page.locator(id)).toHaveAttribute('aria-pressed', 'true')
    if (touch) {
      await page.tap('#far')
      await on('#far')
      await page.tap('#near')
      await on('#near')
    } else {
      await page.keyboard.press('3')
      await on('#far')
      await page.keyboard.press('ArrowLeft')
      await on('#normal')
      await page.click('#near')
      await on('#near')
    }
    // One press gets rid of the whole stock at once; the distance stays.
    await expect(page.locator('#stock')).not.toHaveText('0')
    await (touch ? page.tap('#far') : page.keyboard.press('3'))
    await (touch ? page.tap('#empty') : page.keyboard.press('Space'))
    await expect(page.locator('#stock')).toHaveText('0')
    await on('#far')
    await expect(page.locator('.switch [aria-pressed=true]')).toHaveCount(1)
    await (touch ? page.tap('#near') : page.keyboard.press('1'))
    await page.waitForTimeout(2000)
    expect(await noScroll(page)).toBe(true)
    expect(await drawn(page)).toBe(true)
    await expect(page.locator('a[href*="tradingview"]')).toHaveCount(0)
    if (process.env.SHOTS) { await page.waitForTimeout(9000); await page.screenshot({ path: `${process.env.SHOTS}/game-${width}-${height}.png` }) }
    await expect(page.locator('#verdict')).toBeVisible({ timeout: 70_000 })
    for (const shut = page.locator('details:not([open]) > summary'); await shut.count(); ) await shut.first().click()
    await expect(page.locator('#board li')).toHaveCount(7)
    if (await page.locator('#replay').isVisible()) await expect.poll(() => drawn(page, '#replay', 0)).toBe(true)
    await page.click('#rerun')
    await expect(page.locator('#rerun-out li').first()).toContainText('même empreinte')
    await expect(page.locator('#end .links [data-site=""]')).toHaveAttribute('href', 'https://www.ahmedberrada.com/fr')
    await expect(page.locator('#print')).toHaveText(/^[0-9a-f]{16}$/)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/end-${width}-${height}.png`, fullPage: true })
    expect(await faults(page)).toEqual([])
    // Another theme changes the colours, not what the reader has opened.
    await page.locator('#worst > summary').click()
    await page.click('#end [data-theme-toggle]')
    await expect(page.locator('#worst')).not.toHaveAttribute('open')
    await expect(page.locator('#rerun-out li').first()).toContainText('même empreinte')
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
    expect(card && stage && card.y + card.height <= stage.y + 1 && stage.height > 200).toBe(true)
    expect(await noScroll(page)).toBe(true)
    seen.push((await page.locator('#lesson-text').textContent()) ?? '')
    expect(await faults(page)).toEqual([])
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/lesson-${seen.length}.png` })
    const wanted = page.locator('button.wanted')
    expect(await page.evaluate(() => scrollX + scrollY)).toBe(0)
    await (await wanted.count() ? wanted : page.locator('#lesson-next')).tap()
    if (seen.length === 6) break
    await expect(page.locator('#lesson-text')).not.toHaveText(seen.at(-1) ?? '', { timeout: 15_000 })
  }
  expect(new Set(seen).size).toBe(6)
  await expect(page.locator('#brief')).toBeVisible()
  expect(await noScroll(page)).toBe(true)
  expect(await page.locator('#brief').evaluate((el) => el.scrollHeight <= el.clientHeight + 1)).toBe(true)
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/brief.png` })
  expect(errors).toEqual([])
  await context.close()
})

test('home page: both languages, no accessibility fault', async ({ page }) => {
  await open(page)
  await expect(page.locator('#home h1')).toContainText('entre les deux')
  expect(await noScroll(page)).toBe(true)
  expect(await faults(page)).toEqual([])
  await page.locator('#home [data-lang-toggle]').click()
  await expect(page.locator('#home h1')).toContainText('in between')
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await page.reload()
  await expect(page.locator('#home h1')).toContainText('in between')
})

test('every page has an address, and Back works', async ({ page }) => {
  const errors = await open(page)
  await page.click('#home a[href="#made"]')
  await screen(page, 'made')
  await page.click('#made-play')
  await screen(page, 'game')
  await page.goBack()
  await screen(page, 'made')
  await page.goBack()
  await screen(page, 'home')
  await page.goto('./#made')
  await page.reload()
  await screen(page, 'made')
  expect(errors).toEqual([])
})

test('a challenge opens the same minute, a damaged link opens a normal one', async ({ page }) => {
  await open(page, '?v=4&m=35&s=48')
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
  await page.click('#home a[href="#made"]')
  await expect(page.locator('#verify-out')).toHaveText(/^400 .* 400/, { timeout: 60_000 })
  await expect(page.locator('#verify')).toBeEnabled()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  expect(await faults(page)).toEqual([])
  expect(errors).toEqual([])
})

test('leads back to the portfolio in the language of the page', async ({ page }) => {
  await open(page)
  await expect(page.locator('#home [data-site]')).toHaveAttribute('href', 'https://www.ahmedberrada.com/fr')
  await page.locator('#home [data-lang-toggle]').click()
  await expect(page.locator('#home [data-site]')).toHaveAttribute('href', 'https://www.ahmedberrada.com/')
})

for (const [width, height] of [[667, 375], [844, 340]] as const)
  test(`a phone held sideways, ${width} by ${height}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true, locale: 'fr-FR' })
    const page = await context.newPage()
    await open(page, '', false)
    await page.tap('#play')
    await expect(page.locator('#lesson-next:enabled')).toBeVisible({ timeout: 10_000 })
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
  await page.click('#home a[href="#made"]')
  await expect(page.locator('#verify-out')).toContainText('pas pu')
  await expect(page.locator('#verify')).toBeEnabled()
  await page.unroute('**/fingerprints.txt')
  await page.click('#verify')
  await expect(page.locator('#verify-out')).toHaveText(/^400 .* 400/, { timeout: 60_000 })
  await page.locator('#made [data-lang-toggle]').click()
  await expect(page.locator('#verify-out')).toContainText('identical')
})

// What a host with a strict policy must allow. Without wasm-unsafe-eval nothing starts.
test('runs under a strict content policy', async ({ page }) => {
  await page.route(/\/(\?.*)?$/, async (r) => {
    const reply = await r.fetch()
    await r.fulfill({ response: reply, headers: { ...reply.headers(), 'content-security-policy': "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'self'" } })
  })
  const errors = await open(page)
  await page.click('#home a[href="#made"]')
  await expect(page.locator('#verify-out')).toHaveText(/^400 .* 400/, { timeout: 60_000 })
  expect(errors).toEqual([])
})

test('a pause hides the market', async ({ page }) => {
  await open(page)
  await page.click('#play')
  await page.click('#start')
  await page.click('#hold')
  await expect(page.locator('#pause')).toBeVisible()
  expect(await page.locator('#chart canvas').evaluate((el) => getComputedStyle(el).filter)).toContain('blur')
  await page.click('#resume')
  expect(await page.locator('#chart canvas').evaluate((el) => getComputedStyle(el).filter)).toBe('none')
})

test('light or dark: the system decides, then the reader', async ({ browser }) => {
  const context = await browser.newContext({ colorScheme: 'dark', locale: 'en-GB' })
  const page = await context.newPage()
  const errors = await open(page)
  const paper = () => page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor)
  expect(await paper()).toBe('rgb(10, 10, 10)')
  expect(await faults(page)).toEqual([])
  await page.click('#home [data-theme-toggle]')
  expect(await paper()).toBe('rgb(255, 255, 255)')
  await page.reload()
  await page.waitForSelector('body[data-ready]')
  expect(await paper()).toBe('rgb(255, 255, 255)')
  // The choice is there before the engine: no flash of the other theme.
  await page.route('**/*.wasm', (route) => setTimeout(() => void route.continue(), 800))
  await page.reload({ waitUntil: 'domcontentloaded' })
  expect(await paper()).toBe('rgb(255, 255, 255)')
  await page.waitForSelector('body[data-ready]')
  await page.click('#home a[href="#made"]')
  await screen(page, 'made')
  await page.click('#made [data-theme-toggle]')
  expect(await paper()).toBe('rgb(10, 10, 10)')
  // The title is an outline: its fill is the colour of the page on purpose.
  expect((await new AxeBuilder({ page }).exclude('#made h1').analyze()).violations.map((v) => v.id)).toEqual([])
  expect(errors).toEqual([])
  await context.close()
})
