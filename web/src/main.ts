import '@fontsource-variable/ibm-plex-sans/wght.css'
import './theme.css'
import './layout.css'
import createEngine from './engine/engine.js'
import wasmUrl from './engine/engine.wasm?url'
import { MarketChart, POINT, type ChartLabels } from './chart'
import { Controls } from './controls'
import { drawFractal } from './fractal'
import { LIMIT, ROBOTS, Replay, STEPS, STEP_MS, Session, robotScore, type Move, type RawEngine, type State, type Trade } from './game'
import { TEXTS, money, pickLang, price, type Lang, type Text } from './i18n'
import { challengeUrl, readChallenge, type Challenge } from './link'

// A real jump comes early in this minute, it ruins a player who does not move
// and rewards one who does: a fair first lesson.
const FIRST_SEED = 113

const $ = <T extends HTMLElement = HTMLElement>(id: string): T => {
  const el = document.getElementById(id)
  if (!el) throw new Error(`missing #${id}`)
  return el as T
}
const store = {
  get(key: string): string | null { try { return localStorage.getItem(`sixty.${key}`) } catch { return null } },
  set(key: string, value: string): void { try { localStorage.setItem(`sixty.${key}`, value) } catch { /* private mode */ } },
}

type Screen = 'home' | 'game' | 'end'
interface Finished { seed: number; moves: Move[]; state: State; robots: { name: (typeof ROBOTS)[number]; euros: number }[]; best: number; challenge: Challenge | null }

let lang: Lang = pickLang(store.get('lang'), navigator.languages)
let t: Text = TEXTS[lang]
const still = matchMedia('(prefers-reduced-motion: reduce)')

const labels = (s?: State): ChartLabels => ({
  bid: s ? `${t.chipBuy} ${price(lang, s.bid)}` : '',
  ask: s ? `${t.chipSell} ${price(lang, s.ask)}` : '',
  price: (ticks) => price(lang, ticks),
})

function show(screen: Screen): void {
  document.body.dataset.screen = screen
  scrollTo(0, 0)
}

async function boot(): Promise<void> {
  const raw = (await createEngine({ locateFile: () => wasmUrl })) as unknown as RawEngine
  const rules = raw._rules_version()
  let challenge = readChallenge(location.search, rules)
  let badLink = !challenge && new URLSearchParams(location.search).has('m')

  let chart: MarketChart | null = null
  let replayChart: MarketChart | null = null
  let session: Session | null = null
  let finished: Finished | null = null
  let seed = 0
  let running = false
  let clock = 0
  let frame = 0
  let replayFrame = 0
  let replay: Replay | null = null
  let burstUntil = 0
  let recent: Trade[] = []

  const controls = new Controls((w, s) => session?.quotes(w, s))
  controls.keys(window)
  controls.surface($('chart'))
  controls.button($('tighter'), -1, 0)
  controls.button($('wider'), 1, 0)
  controls.button($('lower'), 0, -1)
  controls.button($('higher'), 0, 1)

  const freshSeed = () => {
    const [n = 1] = crypto.getRandomValues(new Uint32Array(1))
    return n || 1
  }

  function figures(s: State): void {
    const gain = $('gain')
    gain.textContent = money(lang, s.euros)
    gain.className = s.euros > 0 ? 'up' : s.euros < 0 ? 'down' : ''
    $('time').textContent = t.seconds(Math.ceil(((STEPS - s.now) * STEP_MS) / 1000))
    const stock = $('stock')
    const bar = stock.firstElementChild as HTMLElement
    const share = (Math.abs(s.position) / LIMIT) * 50
    bar.style.width = `${share}%`
    bar.style.left = `${s.position < 0 ? 50 - share : 50}%`
    stock.classList.toggle('full', Math.abs(s.position) >= LIMIT - 1)
    stock.setAttribute('aria-label', `${t.stock} : ${s.position * 100}`)
  }

  function hint(s: State): void {
    let text = ''
    let alert = false
    if (s.now < burstUntil) { text = t.hintBurst; alert = true }
    else if (s.position >= LIMIT - 1) text = t.hintLong
    else if (s.position <= 1 - LIMIT) text = t.hintShort
    else if (s.now < 300) text = t.hintStart
    const el = $('hint')
    if (el.textContent !== text) el.textContent = text
    el.classList.toggle('alert', alert)
  }

  // The same thing the red bars show: many trades within a quarter of a second.
  function watchBurst(s: State, trades: Trade[]): void {
    recent = [...recent, ...trades].filter((x) => x.step > s.now - 25)
    if (new Set(recent.map((x) => x.step)).size >= 8) burstUntil = s.now + 70
  }

  function prepare(next: number, brief: boolean): void {
    cancelAnimationFrame(frame)
    stopReplay()
    running = false
    session?.free()
    seed = next
    session = new Session(raw, seed)
    burstUntil = 0
    recent = []
    show('game')
    chart ??= new MarketChart($('chart'), labels())
    chart.clear()
    controls.reset()
    controls.enabled = false
    session.step(POINT)
    const s = session.state()
    chart.setLabels(labels(s))
    chart.push(session, s)
    figures(s)
    $('hint').textContent = ''
    $('pause').hidden = true
    $('brief').hidden = !brief
    briefText()
    if (brief) $('start').focus({ preventScroll: true })
    else start()
  }

  function briefText(): void {
    const box = $('challenge')
    box.hidden = !challenge && !badLink
    box.textContent = challenge ? t.challenged(money(lang, challenge.score)) : t.oldChallenge
  }

  function start(): void {
    $('brief').hidden = true
    $('pause').hidden = true
    running = true
    controls.enabled = true
    clock = performance.now()
    $('chart').focus({ preventScroll: true })
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(loop)
  }

  function pause(): void {
    if (!running) return
    running = false
    controls.enabled = false
    controls.releaseAll()
    cancelAnimationFrame(frame)
    $('pause').hidden = false
    $('resume').focus({ preventScroll: true })
  }

  function loop(now: number): void {
    if (!running || !session || !chart) return
    // A slow frame may be caught up, a long freeze may not: the player saw nothing.
    if (now - clock > 250) clock = now - 250
    let s: State | null = null
    while (now - clock >= POINT * STEP_MS) {
      clock += POINT * STEP_MS
      session.step(POINT)
      s = session.state()
      chart.setLabels(labels(s))
      watchBurst(s, chart.push(session, s))
      if (s.done) break
    }
    if (s) {
      figures(s)
      hint(s)
      if (s.done) { finish(s); return }
    }
    frame = requestAnimationFrame(loop)
  }

  function finish(state: State): void {
    running = false
    controls.enabled = false
    controls.releaseAll()
    if (!session) return
    const best = Math.max(Number(store.get('best') ?? -Infinity), Math.round(state.euros))
    store.set('best', String(best))
    store.set('played', '1')
    badLink = false
    finished = {
      seed, moves: [...session.moves], state, best, challenge,
      robots: ROBOTS.map((name) => ({ name, euros: robotScore(raw, seed, name) })),
    }
    show('end')
    renderEnd()
    $('verdict').focus({ preventScroll: true })
  }

  function reason(s: State): string {
    if (s.fills < 6) return t.whyIdle
    if (s.euros > 0) return s.spread + s.adverse > 0 && s.spread >= s.inventory ? t.whyWon : t.whyWonStock
    if (s.adverse <= s.inventory && s.adverse < 0) return t.whyAdverse
    return s.inventory < 0 ? t.whyStock : t.whySpread
  }

  function renderEnd(): void {
    if (!finished) return
    const { state: s, robots, best, challenge: rival } = finished
    const total = Math.round(s.euros)
    const plain = money(lang, Math.abs(total), false)
    $('verdict').textContent = total > 0 ? t.won(plain) : total < 0 ? t.lost(plain) : t.flat
    $('why').textContent = reason(s)
    $('print').textContent = s.fingerprint
    $('share-out').textContent = ''

    // Round two parts and give the third the rest: the figures shown add up.
    const spread = Math.round(s.spread)
    const adverse = Math.round(s.adverse)
    const parts = [
      { name: t.spread, help: t.spreadHelp, euros: spread },
      { name: t.adverse, help: t.adverseHelp, euros: adverse },
      { name: t.inventory, help: t.inventoryHelp, euros: total - spread - adverse },
    ]
    const widest = Math.max(1, ...parts.map((p) => Math.abs(p.euros)))
    $('parts').replaceChildren(...parts.map((p) => {
      const row = document.createElement('div')
      row.className = 'part'
      const tone = p.euros < 0 ? 'down' : 'up'
      const share = (Math.abs(p.euros) / widest) * 50
      const name = document.createElement('b')
      name.textContent = p.name
      const value = document.createElement('b')
      value.className = tone
      value.textContent = money(lang, p.euros)
      const bar = document.createElement('div')
      bar.className = 'bar'
      const fill = document.createElement('i')
      fill.className = tone
      fill.style.width = `${share}%`
      fill.style.left = `${p.euros < 0 ? 50 - share : 50}%`
      bar.append(fill)
      const help = document.createElement('span')
      help.className = 'small'
      help.textContent = p.help
      row.append(name, value, bar, help)
      return row
    }))

    const rows = [
      { name: t.you, help: '', euros: total, me: true },
      ...robots.map((r) => ({ name: t[r.name], help: `${t.robot}, ${t[`${r.name}Help`]}`, euros: Math.round(r.euros), me: false })),
      ...(rival ? [{ name: t.challenger, help: '', euros: rival.score, me: false }] : []),
    ].sort((a, b) => b.euros - a.euros)
    const line = (r: { name: string; help: string; euros: number; me: boolean }) => {
      const li = document.createElement('li')
      if (r.me) li.className = 'me'
      const who = document.createElement('span')
      who.textContent = r.name
      if (r.help) {
        const small = document.createElement('small')
        small.textContent = r.help
        who.append(small)
      }
      const value = document.createElement('span')
      value.textContent = money(lang, r.euros)
      li.append(who, value)
      return li
    }
    $('board').replaceChildren(...rows.map(line))
    const record = document.createElement('li')
    record.className = 'small'
    record.append(Object.assign(document.createElement('span'), { textContent: t.best }), Object.assign(document.createElement('span'), { textContent: money(lang, best) }))
    $('board').append(record)
    playWorst(finished)
  }

  function stopReplay(): void {
    cancelAnimationFrame(replayFrame)
    replay?.session.free()
    replay = null
  }

  function playWorst(game: Finished): void {
    stopReplay()
    const from = Math.max(0, Math.floor(game.state.worst / POINT) * POINT - 300)
    const until = Math.min(STEPS - POINT, from + 700)
    replayChart ??= new MarketChart($('replay'), labels(), 140)
    const view = replayChart
    $('replay').setAttribute('aria-label', t.replayTitle)

    const probe = new Replay(new Session(raw, game.seed), game.moves)
    probe.advance(game.state.worst)
    const before = probe.session.state().euros
    probe.advance(200)
    const cost = Math.round(probe.session.state().euros - before)
    probe.session.free()
    $('worst-cost').textContent = cost < 0 ? t.replayCost(money(lang, cost)) : t.noWorst

    let last = 0
    const restart = () => {
      replay?.session.free()
      replay = new Replay(new Session(raw, game.seed), game.moves)
      view.clear()
      replay.advance(from)
      replay.session.trades()
    }
    const forward = () => {
      if (!replay) return true
      replay.advance(POINT)
      const s = replay.session.state()
      view.setLabels(labels(s))
      view.push(replay.session, s)
      return s.now >= until
    }
    restart()
    if (still.matches) { while (!forward()) { /* show the whole passage at once */ } stopReplay(); return }
    let rest = 0
    const tick = (now: number) => {
      if (document.body.dataset.screen !== 'end') { stopReplay(); return }
      if (rest && now > rest) { rest = 0; restart() }
      if (!rest && now - last >= 100) { // half speed
        last = now
        if (forward()) rest = now + 2500
      }
      replayFrame = requestAnimationFrame(tick)
    }
    replayFrame = requestAnimationFrame(tick)
  }

  async function share(): Promise<void> {
    if (!finished) return
    const url = challengeUrl(location.href, rules, finished.seed, finished.state.euros)
    const text = t.shareText(money(lang, finished.state.euros))
    const out = $('share-out')
    if (matchMedia('(pointer: coarse)').matches && navigator.share) {
      try { await navigator.share({ text, url }); return } catch (e) { if ((e as Error).name === 'AbortError') return }
    }
    try {
      await navigator.clipboard.writeText(`${text} ${url}`)
      out.textContent = t.copied
    } catch {
      out.textContent = `${t.copyByHand} ${url}`
    }
  }

  function translate(): void {
    t = TEXTS[lang]
    document.documentElement.lang = lang
    document.title = t.title
    document.querySelector('meta[name=description]')?.setAttribute('content', t.description)
    for (const el of document.querySelectorAll<HTMLElement>('[data-t]')) {
      const text = t[el.dataset.t as keyof Text]
      if (typeof text === 'string') el.textContent = text
    }
    $('fractal').setAttribute('aria-label', t.fractalAlt)
    $('chart').setAttribute('aria-label', t.chartAlt)
    if (document.body.dataset.screen === 'end') renderEnd()
  }

  for (const b of document.querySelectorAll('[data-lang-toggle]'))
    b.addEventListener('click', () => {
      lang = lang === 'fr' ? 'en' : 'fr'
      store.set('lang', lang)
      translate()
    })
  $('play').addEventListener('click', () => prepare(challenge?.seed ?? (store.get('played') ? freshSeed() : FIRST_SEED), true))
  $('start').addEventListener('click', start)
  $('resume').addEventListener('click', start)
  $('quit').addEventListener('click', () => show('home'))
  $('again').addEventListener('click', () => prepare(finished?.seed ?? seed, false))
  $('fresh').addEventListener('click', () => { challenge = null; prepare(freshSeed(), false) })
  $('home-link').addEventListener('click', () => show('home'))
  $('share').addEventListener('click', () => void share())
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause() })
  window.addEventListener('blur', pause)
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') pause() })

  translate()
  let stopFractal = drawFractal($<HTMLCanvasElement>('fractal'), still.matches)
  still.addEventListener('change', () => { stopFractal(); stopFractal = drawFractal($<HTMLCanvasElement>('fractal'), still.matches) })
  document.body.dataset.ready = '1'
}

boot().catch((e: unknown) => {
  console.error(e)
  const p = document.createElement('p')
  p.className = 'lead'
  p.setAttribute('role', 'alert')
  p.textContent = TEXTS[lang].failed
  document.querySelector('.pitch')?.replaceChildren(p)
})
