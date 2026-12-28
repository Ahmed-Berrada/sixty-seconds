import '@fontsource-variable/ibm-plex-sans/wght.css'
import './theme.css'
import './layout.css'
import createEngine from './engine/engine.js'
import wasmUrl from './engine/engine.wasm?url'
import { MarketChart, type ChartLabels } from './chart'
import { Controls } from './controls'
import { drawFractal } from './fractal'
import { drawCurve } from './curve'
import { LIMIT, MAX_SKEW, RIVAL, ROBOTS, Replay, STEPS, STEP_MS, SKEW_STEP, Session, WIDTHS, cleared, robotScore, type Move, type RawEngine, type State } from './game'
import { TEXTS, money, pickLang, price, type Lang, type Text } from './i18n'
import { LESSON_STEPS, Lesson, type Key } from './lesson'
import { challengeUrl, readChallenge, type Challenge } from './link'
import { POINT } from './point'
import { showProof } from './proof'
import { tell } from './story'

// A real jump comes early in this minute, it ruins a player who does not move
// and rewards one who does: a fair first lesson.
const FIRST_SEED = 804
// A market that shows, in the right order and quickly, what the lesson explains.
const LESSON_SEED = 5541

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
interface Finished { seed: number; moves: Move[]; state: State; robots: { name: (typeof ROBOTS)[number]; euros: number }[]; best: number; challenge: Challenge | null; mine: number[]; theirs: number[] }

let lang: Lang = pickLang(store.get('lang'), navigator.languages)
let t: Text = TEXTS[lang]
const still = matchMedia('(prefers-reduced-motion: reduce)')

const labels = (): ChartLabels => ({
  buy: t.chipBuy, sell: t.chipSell, market: t.chipMarket, full: t.chipFull,
  crowdBuy: t.crowdBuy, crowdSell: t.crowdSell,
  jump: (cents, euros) => t.jump(cents, euros === null ? null : money(lang, euros)),
  price: (ticks) => price(lang, ticks),
  euros: (value) => money(lang, value),
})
// The portfolio, in the language of the page.
const SITE = { fr: 'https://www.ahmedberrada.com/fr', en: 'https://www.ahmedberrada.com/' }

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
  let rival: Session | null = null
  let mine: number[] = []
  let theirs: number[] = []
  let lesson: Lesson | null = null
  let unlock = 0
  let sayProof: (() => void) | null = null

  const controls = new Controls((w, s) => {
    session?.quotes(w, s)
    settings()
    if (lesson && !running) pressed()
    else if (!running) chart?.show()
  })
  controls.keys(window)
  controls.surface($('chart'))
  controls.button($('tighter'), -1, 0)
  controls.button($('wider'), 1, 0)
  controls.button($('lower'), 0, -1)
  controls.button($('higher'), 0, 1)
  $('centre').addEventListener('click', () => controls.centre())

  const freshSeed = () => {
    const [n = 1] = crypto.getRandomValues(new Uint32Array(1))
    return n || 1
  }

  function figures(s: State): void {
    const gain = $('gain')
    gain.textContent = money(lang, s.euros)
    gain.className = s.euros > 0 ? 'up' : s.euros < 0 ? 'down' : ''
    $('time').textContent = t.seconds(Math.ceil(((STEPS - s.now) * STEP_MS) / 1000))
    if (rival) $('rival').textContent = money(lang, rival.state().euros)
    const bar = $('stock').firstElementChild as HTMLElement
    const share = (Math.abs(s.position) / LIMIT) * 50
    bar.style.width = `${share}%`
    bar.style.left = `${s.position < 0 ? 50 - share : 50}%`
    const full = Math.abs(s.position) >= LIMIT
    const shares = Math.abs(s.position) * 100
    const text = $('stock-text')
    text.textContent = s.position === 0 ? t.stockNone : s.position > 0 ? t.stockLong(shares, full) : t.stockShort(shares, full)
    text.classList.toggle('full', full)
    $('time').classList.toggle('down', !lesson && STEPS - s.now <= 1000)
  }

  // Both settings as a row of dots: what stays pressed must be seen.
  function gauge(el: HTMLElement, lit: number, count: number, middle: boolean, text: string): void {
    el.setAttribute('aria-label', text)
    el.replaceChildren(...Array.from({ length: count }, (_, i) => {
      const dot = document.createElement('i')
      dot.classList.toggle('on', middle ? i === lit : i <= lit)
      dot.classList.toggle('zero', middle && i === (count - 1) / 2)
      return dot
    }))
  }
  function settings(): void {
    gauge($('gap'), controls.width, WIDTHS.length, false, t.gapAlt(controls.width + 1, WIDTHS.length))
    const sides = MAX_SKEW / SKEW_STEP
    gauge($('level'), sides + controls.skew / SKEW_STEP, 2 * sides + 1, true, t.shiftAlt(controls.skew))
    $('centre').hidden = controls.skew === 0
    $('shift').hidden = controls.skew !== 0
  }

  function prepare(next: number, brief: boolean, teach = false): void {
    cancelAnimationFrame(frame)
    running = false
    session?.free()
    seed = next
    session = new Session(raw, seed)
    rival?.free()
    rival = teach ? null : new Session(raw, seed, RIVAL)
    mine = [0]
    theirs = [0]
    lesson = teach ? new Lesson((p) => price(lang, p)) : null
    document.body.toggleAttribute('data-lesson', teach)
    ask(null)
    if (teach) { $('lesson-count').textContent = t.lessonCount(1, LESSON_STEPS); $('lesson-text').textContent = ''; $('lesson-skip').style.visibility = ''; session.open(false) }
    show('game')
    chart ??= new MarketChart($('chart'), labels())
    chart.clear()
    controls.reset()
    settings()
    controls.enabled = false
    advance()
    const s = session.state()
    chart.push(session, s)
    chart.show()
    figures(s)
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

  function advance(): void {
    const before = session?.state().position ?? 0
    session?.step(POINT)
    if (cleared(before, session?.state().position ?? 0, controls.skew)) {
      controls.skew = 0
      session?.quotes(controls.width, 0)
      settings()
    }
    rival?.step(POINT)
    mine.push(session?.state().euros ?? 0)
    theirs.push(rival?.state().euros ?? 0)
  }

  // The lesson: the market runs, stops at an idea, waits for the player.
  function ask(shown: Lesson | null): void {
    // The card keeps its place and its text while the market runs.
    $('lesson').hidden = !lesson
    document.body.toggleAttribute('data-stock', lesson?.stockShown ?? true)
    const pad = [...document.querySelectorAll<HTMLButtonElement>('.pad button')]
    const next = $<HTMLButtonElement>('lesson-next')
    for (const b of pad) { b.classList.remove('wanted'); b.disabled = lesson !== null }
    next.disabled = true
    $('lesson-press').textContent = ''
    controls.allow = null
    if (!shown) return
    const card = shown.card(t)
    $('lesson-count').textContent = t.lessonCount(card.number, LESSON_STEPS)
    $('lesson-text').textContent = card.text
    $('lesson-skip').style.visibility = card.last ? 'hidden' : ''
    next.textContent = card.last ? t.lessonEnd : t.lessonNext
    if (card.key) {
      const button = $<HTMLButtonElement>(card.key)
      button.classList.add('wanted')
      button.disabled = false
      $('lesson-press').textContent = t.lessonPress(t[card.key])
      controls.allow = (key: Key) => shown.allows(key)
      button.focus({ preventScroll: true })
    } else {
      // A double tap on the previous card must not dismiss this one unread.
      window.clearTimeout(unlock)
      unlock = window.setTimeout(() => {
        if (lesson !== shown || running) return
        next.disabled = false
        next.focus({ preventScroll: true })
      }, 400)
    }
  }

  function halt(): void {
    running = false
    controls.releaseAll()
    controls.enabled = lesson?.card(t).key != null
    chart?.show()
    ask(lesson)
  }

  // Each press moves the market a little, so that the new prices are seen.
  function pressed(): void {
    if (!lesson || !session || !chart) return
    advance()
    const s = session.state()
    lesson.observe(s, chart.push(session, s))
    chart.show()
    figures(s)
    if (lesson.satisfied(controls.width, controls.skew)) goOn()
    else if (lesson.card(t).key) $('lesson-press').textContent = t.lessonMore
  }

  function goOn(): void {
    if (!lesson) return
    if (lesson.card(t).last) { endLesson(); return }
    lesson.next()
    session?.open(lesson.open)
    start()
  }

  function endLesson(): void {
    store.set('taught', '1')
    openGame()
  }

  function start(): void {
    $('brief').hidden = true
    $('pause').hidden = true
    ask(null)
    running = true
    controls.enabled = lesson === null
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
      advance()
      s = session.state()
      const trades = chart.push(session, s)
      if (lesson?.watch(s, trades)) { figures(s); halt(); return }
      if (s.done) break
    }
    if (s) {
      figures(s)
      if (s.done) { finish(s); return }
    }
    chart.show(still.matches ? 0 : (now - clock) / (POINT * STEP_MS))
    frame = requestAnimationFrame(loop)
  }

  function finish(state: State): void {
    running = false
    controls.enabled = false
    controls.releaseAll()
    if (!session) return
    const best = Math.max(Number(store.get(`best.${rules}`) ?? -Infinity), Math.round(state.euros))
    store.set(`best.${rules}`, String(best))
    store.set(`played.${rules}`, '1')
    badLink = false
    finished = {
      seed, moves: [...session.moves], state, best, challenge, mine, theirs,
      robots: ROBOTS.map((name) => ({ name, euros: robotScore(raw, seed, name) })),
    }
    show('end')
    renderEnd()
    $('verdict').focus({ preventScroll: true })
  }

  function reason(s: State): string {
    if (s.fills < 6 && Math.abs(s.euros) < 30) return t.whyIdle
    if (s.euros > 0) return t.whyWon(money(lang, s.spread + s.adverse), money(lang, s.inventory))
    if (s.adverse <= s.inventory && s.adverse < 0) return t.whyAdverse
    return s.inventory < 0 ? t.whyStock : t.whySpread
  }

  function renderEnd(): void {
    if (!finished) return
    const { state: s, robots, best, challenge: rival } = finished
    const total = Math.round(s.euros)
    const plain = money(lang, Math.abs(total), false)
    $('verdict').textContent = total > 0 ? t.won(plain) : total < 0 ? t.lost(plain) : t.flat
    const theirTotal = Math.round(robots.find((r) => r.name === RIVAL)?.euros ?? 0)
    $('duel').textContent = total > theirTotal ? (total > 0 ? t.beat : t.lessBad)(money(lang, theirTotal)) : total < theirTotal ? (theirTotal < 0 ? t.beatenLess : t.beaten)(money(lang, theirTotal)) : t.level
    $('why').textContent = reason(s)
    $('print').textContent = s.fingerprint
    $('share-out').textContent = ''
    $('rerun-out').replaceChildren()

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
    explain(finished)
  }

  function explain(game: Finished): void {
    const story = tell(raw, game.seed, game.moves, game.state)
    const curve = document.querySelector<SVGSVGElement>('#curve')
    if (curve) {
      curve.setAttribute('aria-label', t.curveAlt)
      drawCurve(curve, game.mine, game.theirs, story ? [game.state.worst / POINT, game.state.worst / POINT + 200 / POINT] : null)
    }
    $('replay').hidden = !story
    $('story').replaceChildren()
    $('lessons').replaceChildren()
    $('worst-cost').textContent = story ? money(lang, story.cost) : t.noWorst
    if (!story) return

    replayChart ??= new MarketChart($('replay'), labels())
    const view = replayChart
    $('replay').setAttribute('aria-label', t.replayTitle)
    view.clear()
    const replay = new Replay(new Session(raw, game.seed), game.moves)
    replay.advance(story.from)
    replay.session.trades()
    let [low, high] = [Infinity, -Infinity]
    while (replay.session.state().now < story.until) {
      replay.advance(POINT)
      const s = replay.session.state()
      view.push(replay.session, s)
      low = Math.min(low, s.mid)
      high = Math.max(high, s.mid)
    }
    replay.session.free()
    const { stock, picked, end } = story.marks
    view.still(low, high, [stock, ...(picked ? [picked] : []), end])

    const shares = Math.abs(story.stock) * 100
    const facts = [story.stock === 0 ? t.storyStockNone : story.stock > 0 ? t.storyStockLong(shares) : t.storyStockShort(shares)]
    if (story.picked) {
      const at = price(lang, story.picked.price)
      facts.push(story.picked.side > 0 ? t.storyPickedBuy(story.picked.count * 100, at) : t.storyPickedSell(story.picked.count * 100, at))
    }
    const cents = Math.round(Math.abs(story.move))
    facts.push(cents < 3 ? t.storyFlat : t.storyMove(cents, story.move > 0))
    $('story').replaceChildren(...facts.map((text, i) => {
      const li = document.createElement('li')
      li.append(Object.assign(document.createElement('i'), { textContent: String(i + 1) }), Object.assign(document.createElement('span'), { textContent: text }))
      return li
    }))
    const advice: string[] = []
    if (story.sign) advice.push(t.storySign(story.sign.buys, story.sign.sells))
    if (story.wider !== null) advice.push(t.storyWider(money(lang, story.wider), money(lang, story.cost), new Intl.NumberFormat(lang, { maximumFractionDigits: 1 }).format(story.ahead / 100)))
    $('lessons').replaceChildren(...advice.map((text) => Object.assign(document.createElement('p'), { textContent: text })))
  }

  // The recorded moves alone give the whole game back. Without the last one, another game.
  function rerun(): void {
    if (!finished) return
    const { seed: from, moves, state } = finished
    const again = (list: Move[]) => {
      const replay = new Replay(new Session(raw, from), list)
      const began = performance.now()
      replay.advance(STEPS)
      const ms = performance.now() - began
      const s = replay.session.state()
      replay.session.free()
      return { ms, s }
    }
    const same = again(moves)
    const lines = [same.s.fingerprint === state.fingerprint
      ? t.rerunSame(moves.length, new Intl.NumberFormat(lang, { maximumFractionDigits: 1 }).format(same.ms))
      : t.rerunBroken]
    if (moves.length > 0) {
      const other = again(moves.slice(0, -1)).s
      if (other.fingerprint !== state.fingerprint) lines.push(t.rerunOther(money(lang, other.euros), other.fingerprint))
    }
    $('rerun-out').replaceChildren(...lines.map((text) => Object.assign(document.createElement('li'), { textContent: text })))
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
    $('cells').setAttribute('aria-label', t.cellsAlt)
    for (const a of document.querySelectorAll<HTMLAnchorElement>('[data-site]')) a.href = SITE[lang] + (a.dataset.site ? `#${a.dataset.site}` : '')
    for (const g of document.querySelectorAll<HTMLElement>('[data-label]')) g.setAttribute('aria-label', g.dataset.label === 'gap' ? t.gap : t.shift)
    chart?.setLabels(labels())
    replayChart?.setLabels(labels())
    $('chart').setAttribute('aria-label', t.chartAlt)
    settings()
    sayProof?.()
    if (document.body.dataset.screen === 'end') renderEnd()
  }

  for (const b of document.querySelectorAll('[data-lang-toggle]'))
    b.addEventListener('click', () => {
      lang = lang === 'fr' ? 'en' : 'fr'
      store.set('lang', lang)
      translate()
    })
  const openGame = () => prepare(challenge?.seed ?? (store.get(`played.${rules}`) ? freshSeed() : FIRST_SEED), true)
  const openLesson = () => { prepare(LESSON_SEED, false, true) }
  $('play').addEventListener('click', () => (store.get('taught') ? openGame() : openLesson()))
  $('lesson-again').addEventListener('click', openLesson)
  $('lesson-skip').addEventListener('click', endLesson)
  $('lesson-next').addEventListener('click', goOn)
  $('start').addEventListener('click', start)
  $('resume').addEventListener('click', () => { $('pause').hidden = true; start() })
  const leave = () => {
    running = false
    controls.enabled = false
    controls.releaseAll()
    cancelAnimationFrame(frame)
    show('home')
  }
  for (const id of ['quit', 'lesson-home', 'brief-home']) $(id).addEventListener('click', leave)
  $('again').addEventListener('click', () => prepare(finished?.seed ?? seed, false))
  $('fresh').addEventListener('click', () => { challenge = null; prepare(freshSeed(), false) })
  $('hold').addEventListener('click', pause)
  $('lesson-end').addEventListener('click', openLesson)
  $('rerun').addEventListener('click', rerun)
  $('share').addEventListener('click', () => void share())
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause() })
  window.addEventListener('blur', pause)
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') pause() })

  translate()
  sayProof = showProof($<HTMLCanvasElement>('cells'), $<HTMLButtonElement>('verify'), $('verify-out'), () => ({ lang, t }))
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
