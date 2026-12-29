import '@fontsource-variable/figtree/wght.css'
import './theme.css'
import './layout.css'
import createEngine from './engine/engine.js'
import wasmUrl from './engine/engine.wasm?url'
import { MarketChart, type ChartLabels } from './chart'
import { Controls } from './controls'
import { palette, repaint } from './canvas'
import { drawCurve } from './curve'
import { BUTTONS, DISTANCES, EXIT_COST, LEVELS, LIMIT, Replay, STEPS, STEP_MS, Session, robotScore, type Level, type Move, type RawEngine, type State } from './game'
import { LANGS, TEXTS, money, pickLang, price, type Lang, type Text } from './i18n'
import { LESSON_STEPS, Lesson } from './lesson'
import { challengeUrl, readChallenge, type Challenge } from './link'
import { afterGame, beats, isOpen, readLadder } from './opponent'
import { drawPlate, turn } from './plate'
import firstMinutes from './first-minutes.txt?raw'
import { dodged } from './picture'
import { POINT } from './point'
import { showProof } from './proof'
import { drawSeal } from './seal'
import { tell, type Place } from './story'

// A real jump comes early in this minute, it ruins a player who does not move
// and rewards one who does: a fair first lesson.
const FIRST_SEED = 110716
// A market that shows, in the right order and quickly, what the lesson explains.
const LESSON_SEED = 44910

const $ = <T extends HTMLElement = HTMLElement>(id: string): T => {
  const el = document.getElementById(id)
  if (!el) throw new Error(`missing #${id}`)
  return el as T
}
const store = {
  get(key: string): string | null { try { return localStorage.getItem(`sixty.${key}`) } catch { return null } },
  set(key: string, value: string): void { try { localStorage.setItem(`sixty.${key}`, value) } catch { /* private mode */ } },
}

type Screen = 'home' | 'made' | 'game' | 'end'
const BOARD = ['master', 'rival', 'slow', 'still', 'masher'] as const // the robots shown at the end
interface Finished { seed: number; moves: Move[]; state: State; level: Level; won: boolean; seen: boolean; opened: Level | null; robots: { name: (typeof BOARD)[number]; euros: number }[]; best: number; record: 'first' | 'new' | 'old'; challenge: Challenge | null; mine: number[]; theirs: number[]; dodges: { won: number; all: number } }

let lang: Lang = pickLang(store.get('lang'), navigator.languages)
let t: Text = TEXTS[lang]
const still = matchMedia('(prefers-reduced-motion: reduce)')

const labels = (): ChartLabels => ({
  buy: t.chipBuy, sell: t.chipSell, full: t.chipFull, resting: t.chipRest, falseAlarm: t.falseAlarm,
  buying: t.crowdBuy, selling: t.crowdSell, allBuy: t.crowdAllBuy, allSell: t.crowdAllSell,
  jump: t.jump,
  result: (euros) => t.jumpYou(money(lang, euros)),
  price: (ticks) => price(lang, ticks),
  euros: (value) => money(lang, value),
})
// The portfolio, in the language of the page.
const SITE = { fr: 'https://www.ahmedberrada.com/fr', en: 'https://www.ahmedberrada.com/' }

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
  let safe: number[] = [] // the same without the price of the exits
  let mids: number[] = []
  let theirs: number[] = []
  const known = new Set<number>() // minutes finished on this visit: played from memory, they open nothing
  let lesson: Lesson | null = null
  let unlock = 0
  let proof: ReturnType<typeof showProof> | null = null
  let ladder = readLadder(store.get(`beaten.${rules}`))
  let level: Level = ladder.chosen

  const plate = drawPlate($<HTMLCanvasElement>('plate'), raw, () => still.matches, () => ({ sell: t.plateSell, buy: t.plateBuy, price: (ticks) => price(lang, ticks) }))

  function show(screen: Screen): void {
    document.body.dataset.screen = screen
    scrollTo(0, 0)
    plate(screen === 'home')
    if (screen === 'made' && !proved) { proved = true; proof?.run() }
  }
  let proved = false
  // Every page change goes through the address, so that Back works.
  let turning = false
  function go(address: string, change: () => void): void {
    if (turning) return
    turning = true
    turn($<HTMLCanvasElement>('turn'), still.matches, () => {
      turning = false
      if (location.hash !== address) history.pushState(null, '', address || location.pathname + location.search)
      change()
    })
  }
  const leave = () => {
    running = false
    controls.enabled = false
    cancelAnimationFrame(frame)
    show('home')
  }
  const openMade = () => { show('made'); document.querySelector<HTMLElement>('#made h1')?.focus({ preventScroll: true }) }
  window.addEventListener('popstate', () => {
    if (location.hash === '#made') openMade()
    else if (location.hash === '#play' && finished && document.body.dataset.screen === 'made') show('end')
    else leave()
  })

  const controls = new Controls((button) => {
    if (!session || !chart) return
    session.press(button)
    if (lesson && !running) { pressed(); return }
    pad(session.state())
  })
  controls.keys(window)
  for (const b of BUTTONS) controls.button($(b), b)

  const freshSeed = () => {
    const [n = 1] = crypto.getRandomValues(new Uint32Array(1))
    return n || 1
  }

  // The first opponent is met on calm minutes that the lab has chosen and checked.
  const calm = firstMinutes.trim().split('\n').map(Number)
  const calmSeed = () => calm[freshSeed() % calm.length] ?? freshSeed()
  const nextSeed = () => (level === 'slow' ? calmSeed() : freshSeed())

  function figures(s: State): void {
    const gain = $('gain')
    // In the last ten seconds both totals count what the bell will charge: no surprise then.
    const late = !lesson && STEPS - s.now <= 1000
    const net = (p: State) => p.euros - (late ? Math.abs(p.position) * EXIT_COST : 0)
    const total = net(s)
    const theirs = rival ? net(rival.state()) : 0
    gain.textContent = money(lang, total)
    // Green is for winning: above zero and ahead.
    gain.className = total < 0 ? 'down' : total > 0 && total >= theirs ? 'up' : ''
    $('time').textContent = t.seconds(Math.ceil(((STEPS - s.now) * STEP_MS) / 1000))
    if (rival) {
      $('rival').textContent = money(lang, theirs)
      // What it is doing right now: the opponent plays the same minute, in the open.
      $('rival-name').textContent = `${t[level].replace('The ', '')}, ${t[rival.state().distance].toLowerCase()}`
      const gap = Math.round(total) - Math.round(theirs)
      $('you').textContent = late ? t.atBell : gap > 0 ? t.ahead : gap < 0 ? t.behind : t.gain
    }
    $('time').classList.toggle('late', late)
    pad(s)
  }

  const emptyName = (position: number): string => (position > 0 ? t.sellAll : position < 0 ? t.buyAll : t.empty)

  // The four buttons: which distance is on, how much stock there is, and what leaving costs.
  function pad(s: State): void {
    controls.current = s.distance
    for (const b of DISTANCES) $(b).setAttribute('aria-pressed', String(b === s.distance))
    const share = Math.abs(s.position) / LIMIT
    const [button, text] = [$('empty'), $('stock')]
    ;(button.firstElementChild as HTMLElement).style.transform = `scaleX(${share})`
    button.classList.toggle('full', share >= 1)
    button.classList.toggle('heavy', share >= 0.6)
    button.classList.toggle('none', share === 0)
    // Against the first opponent, and in the lesson, the button says what the crowd announces for this stock.
    const crowd = lesson || level === 'slow' ? chart?.crowdWay ?? 0 : 0
    const luck = Math.sign(s.position) * crowd
    button.classList.toggle('lose', luck < 0)
    button.classList.toggle('win', luck > 0)
    text.textContent = String(Math.abs(s.position) * 100)
    $('empty-name').textContent = emptyName(s.position)
    $('empty-cost').textContent = t.emptyHelp(Math.abs(s.position) * EXIT_COST)
    $('stock-way').textContent = s.position === 0 ? t.stockNone : luck < 0 ? t.stockLose : luck > 0 ? t.stockWin : (s.position > 0 ? t.stockLong : t.stockShort)(share >= 1)
  }

  function prepare(next: number, brief: boolean, teach = false): void {
    cancelAnimationFrame(frame)
    running = false
    session?.free()
    seed = next
    session = new Session(raw, seed)
    rival?.free()
    rival = teach ? null : new Session(raw, seed, level)
    $('rival-name').textContent = t[level].replace('The ', '')
    mine = [0]
    safe = [0]
    mids = [session.state().mid]
    theirs = [0]
    lesson = teach ? new Lesson((p) => price(lang, p)) : null
    document.body.toggleAttribute('data-lesson', teach)
    ask(null)
    if (teach) { $('lesson-count').textContent = t.lessonCount(1, LESSON_STEPS); $('lesson-text').textContent = t.lessonWait }
    show('game')
    if (!chart) {
      chart = new MarketChart($('chart'), labels(), () => still.matches)
      chart.onLoss = () => {
        if (still.matches) return
        $('chart').classList.remove('hit')
        void $('chart').offsetWidth // starts the animation again
        $('chart').classList.add('hit')
        navigator.vibrate?.(70)
      }
    }
    lessonEnd = 0
    chart.clear()
    $('chart').classList.remove('hit')
    chart.hideResults(teach)
    controls.enabled = false
    advance()
    const s = session.state()
    chart.push(session, s)
    chart.show()
    figures(s)
    $('pause').hidden = true
    $('brief').hidden = !brief
    modal(brief)
    briefText()
    if (brief) $('start').focus({ preventScroll: true })
    else start()
  }

  // Behind an open sheet, nothing answers.
  const modal = (on: boolean) => { for (const el of document.querySelectorAll('.pad, .figures')) el.toggleAttribute('inert', on) }

  function choose(name: Level): void {
    // Each opponent has its minutes: chosen ones for the first, any for the others.
    const other = name !== level && !challenge
    level = name
    prepare(other ? nextSeed() : seed, true)
    $('levels').querySelector<HTMLElement>('[aria-pressed=true]')?.focus({ preventScroll: true })
  }
  function briefText(): void {
    $('levels').replaceChildren(...LEVELS.map((name, i) => {
      const b = document.createElement('button')
      b.disabled = !isOpen(ladder, name) && !challenge
      b.setAttribute('aria-pressed', String(name === level))
      b.append(Object.assign(document.createElement('b'), { textContent: t[name] }), Object.assign(document.createElement('small'), { textContent: b.disabled ? t.locked(t[LEVELS[i - 1] ?? 'slow']) : i < ladder.beaten ? t.beatenOnce : t[`${name}Help`] }))
      b.addEventListener('click', () => choose(name))
      return b
    }))
    const box = $('challenge')
    box.hidden = !challenge && !badLink
    box.textContent = challenge ? t.challenged(money(lang, challenge.score)) : t.oldChallenge
  }

  function advance(): void {
    session?.step(POINT)
    rival?.step(POINT)
    const s = session?.state()
    mine.push(s?.euros ?? 0)
    safe.push((s?.euros ?? 0) - (s?.exits ?? 0))
    mids.push(s?.mid ?? 0)
    theirs.push(rival?.state().euros ?? 0)
  }

  // The lesson: the market runs, stops at an idea, waits for the player.
  function ask(shown: Lesson | null): void {
    // The card keeps its place and its text while the market runs.
    $('lesson').hidden = !lesson
    document.body.toggleAttribute('data-stock', lesson?.stockShown ?? true)
    const next = $<HTMLButtonElement>('lesson-next')
    for (const b of BUTTONS) { $(b).classList.remove('wanted'); $<HTMLButtonElement>(b).disabled = lesson !== null }
    next.disabled = true
    $('lesson-press').textContent = ''
    controls.allow = null
    if (!shown) return
    const card = shown.card(t)
    $('lesson-count').textContent = t.lessonCount(card.number, LESSON_STEPS)
    $('lesson-text').textContent = card.text
    if (card.press) {
      const button = $<HTMLButtonElement>(card.press)
      button.classList.add('wanted')
      button.disabled = false
      $('lesson-press').textContent = t.lessonPress(card.press === 'empty' ? emptyName(session?.state().position ?? 0) : t[card.press])
      controls.allow = card.press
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
    controls.enabled = lesson?.card(t).press != null
    chart?.show(0, true)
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
    goOn()
  }

  function goOn(): void {
    if (!lesson) return
    // The last press is worth seeing: the customers come before the game opens.
    if (lesson.card(t).last) { lessonEnd = (session?.state().now ?? 0) + 250; start(); $('lesson-press').textContent = t.lessonEnd; return }
    lesson.next()
    start()
  }

  let lessonEnd = 0
  function endLesson(): void {
    store.set('taught', '1')
    openGame()
  }

  function start(): void {
    $('brief').hidden = true
    $('pause').hidden = true
    modal(false)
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
    cancelAnimationFrame(frame)
    $('pause').hidden = false
    modal(true)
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
      if (lesson && lessonEnd > 0) {
        if (s.now < lessonEnd && !s.done) continue
        running = false
        endLesson()
        return
      }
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
    if (!session) return
    const before = store.get(`best.${rules}`)
    const best = Math.max(Number(before ?? -Infinity), Math.round(state.euros))
    const record = before === null ? 'first' : best > Number(before) ? 'new' : 'old'
    store.set(`best.${rules}`, String(best))
    store.set(`played.${rules}`, '1')
    badLink = false
    const theirTotal = theirs.at(-1) ?? 0
    const won = beats(state.euros, theirTotal)
    const seen = known.has(seed)
    known.add(seed)
    const after = afterGame(ladder, level, won && !seen)
    ladder = after.ladder
    store.set(`beaten.${rules}`, String(ladder.beaten))
    finished = {
      seed, moves: [...session.moves], state, best, record, challenge, mine, theirs, dodges: dodged(mids, safe), level, won, opened: after.opened, seen,
      robots: BOARD.map((name) => ({ name, euros: robotScore(raw, seed, name) })),
    }
    show('end')
    renderEnd()
    $('verdict').focus({ preventScroll: true })
  }

  // The parts are rounded, the stock's takes the rest: the figures shown add up.
  const stockPart = (s: State) => Math.round(s.euros) - Math.round(s.spread) - Math.round(s.adverse) - Math.round(s.exits)

  function reason(s: State): string {
    if (s.fills < 6 && Math.abs(s.euros) < 30) return t.whyIdle
    if (s.euros > 0) return t.whyWon(money(lang, Math.round(s.spread) + Math.round(s.adverse)), money(lang, stockPart(s)), money(lang, Math.round(s.exits)))
    if (s.exits < s.inventory && s.exits < s.adverse) return t.whyExits
    if (s.adverse <= s.inventory && s.adverse < 0) return t.whyAdverse
    return s.inventory < 0 ? t.whyStock : t.whySpread
  }

  function renderEnd(): void {
    if (!finished) return
    const { state: s, robots, best, challenge: asked } = finished
    const total = Math.round(s.euros)
    const theirTotal = Math.round(finished.theirs.at(-1) ?? 0)
    const name = t[finished.level]
    const their = money(lang, theirTotal)
    const gap = Math.abs(total - theirTotal)
    const mine = money(lang, total)
    $('verdict').textContent = finished.won ? t.beat(name) : total > theirTotal ? t.nobody : total < theirTotal ? t.beaten(name) : t.level
    $('duel').textContent = [t.scores(mine, their), finished.won || total >= theirTotal ? '' : gap <= 15 ? t.close(gap) : '', !finished.won && total > theirTotal ? t.aboveZero : ''].filter(Boolean).join(' ')
    const next = LEVELS[LEVELS.indexOf(finished.level) + 1]
    const top = money(lang, best)
    // A best score below zero is nothing to boast about.
    const reached = best <= 0 ? '' : finished.record === 'old' ? t.toRecord(top) : t.record(top, finished.record === 'first')
    const { won: dodges, all } = finished.dodges
    $('goal').textContent = [all ? t.dodged(dodges, all) : '', reached, finished.won && finished.seen && next && !isOpen(ladder, next) ? t.fromMemory(t[next]) : finished.won ? (ladder.beaten === LEVELS.length ? t.champion : '') : next && !isOpen(ladder, next) ? t.unlock(name, t[next]) : ''].filter(Boolean).join(' ')
    $('fresh').textContent = finished.opened ? t.nextLevel(t[finished.opened]) : t.fresh
    $('curve-you').textContent = `${t.gain} ${mine}`
    $('curve-rival').textContent = `${name} ${their}`
    $('seal').setAttribute('aria-label', t.sealAlt)
    drawSeal($<HTMLCanvasElement>('seal'), finished.mine, finished.theirs, finished.won, money(lang, finished.state.euros))
    $('why').textContent = reason(s)
    $('print').textContent = s.fingerprint
    $('share-out').textContent = ''
    $('rerun-out').replaceChildren()

    const spread = Math.round(s.spread)
    const adverse = Math.round(s.adverse)
    const parts = [
      { name: t.spread, help: t.spreadHelp, euros: spread },
      { name: t.adverse, help: t.adverseHelp, euros: adverse },
      { name: t.inventory, help: t.inventoryHelp, euros: stockPart(s) },
      { name: t.exits, help: t.exitsHelp, euros: Math.round(s.exits) },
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
      ...robots.map((r) => ({ name: t[r.name], help: `${t.robot}, ${r.name === 'slow' ? t.slowPlay : t[`${r.name}Help`]}`, euros: Math.round(r.euros), me: false })),
      ...(asked ? [{ name: t.challenger, help: '', euros: asked.score, me: false }] : []),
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
      const scale = drawCurve(curve, game.mine, game.theirs, story ? [game.state.worst / POINT, game.state.worst / POINT + 200 / POINT] : null)
      $('curve-top').textContent = money(lang, scale.high - 10)
      $('curve-low').textContent = money(lang, scale.low + 10)
      $('curve-zero').textContent = money(lang, 0)
      $('curve-zero').style.top = `${scale.zero}%`
      $('curve-zero').hidden = scale.zero < 22 || scale.zero > 78
      $('curve-worst').hidden = story === null
      $('curve-bell').hidden = [game.mine, game.theirs].every((g) => (g.at(-1) ?? 0) - (g.at(-2) ?? 0) > -4)
    }
    $('replay').hidden = !story
    $<HTMLDetailsElement>('worst').open = story !== null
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

    const shares = Math.abs(story.stock) * 100
    const { stock, picked, end } = story.marks
    const facts: [Place, string][] = [[stock, story.stock === 0 ? t.storyStockNone : story.stock > 0 ? t.storyStockLong(shares) : t.storyStockShort(shares)]]
    if (story.picked && picked) {
      const at = price(lang, story.picked.price)
      facts.push([picked, story.picked.side > 0 ? t.storyPickedBuy(story.picked.count * 100, at) : t.storyPickedSell(story.picked.count * 100, at)])
    }
    const cents = Math.round(Math.abs(story.move))
    facts.push([end, cents < 3 ? t.storyFlat : t.storyMove(cents, story.move > 0)])
    if (story.exit) {
      const { lots, paid, kept } = story.exit
      facts.push([story.exit, t.storyExit(Math.abs(lots) * 100, money(lang, paid, false), kept < -paid ? money(lang, -kept, false) : null)])
    }
    facts.sort(([a], [b]) => a.step - b.step)
    view.still(low, high, facts.map(([place], i) => ({ ...place, text: String(i + 1) })), story.worst)
    $('story').replaceChildren(...facts.map(([, text], i) => {
      const li = document.createElement('li')
      li.append(Object.assign(document.createElement('i'), { textContent: String(i + 1) }), Object.assign(document.createElement('span'), { textContent: text }))
      return li
    }))
    const advice: string[] = []
    if (story.sign) advice.push(t.storySign(story.sign.buys, story.sign.sells))
    if (story.exit) {
      const { lots, paid, kept } = story.exit
      advice.push(t.storyExit(Math.abs(lots) * 100, money(lang, paid, false), kept < -paid ? money(lang, -kept, false) : null))
    }
    if (story.wider !== null) advice.push(t.storyWider(money(lang, story.wider - story.cost, false), new Intl.NumberFormat(lang, { maximumFractionDigits: 1 }).format(story.ahead / 100), story.leave ? emptyName(story.leave) : null))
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
      ? t.rerunSame(moves.length, new Intl.NumberFormat(lang, { maximumFractionDigits: 1 }).format(Math.max(1, same.ms)))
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
    for (const b of document.querySelectorAll('[data-lang-toggle]')) {
      b.replaceChildren(...LANGS.flatMap((l, i) => {
        const el = document.createElement(l === lang ? 'b' : 'span')
        el.textContent = l.toUpperCase()
        return i ? [' / ', el] : [el]
      }))
      b.setAttribute('aria-label', `${LANGS.map((l) => l.toUpperCase()).join(' / ')}, ${t.language}`)
    }
    for (const b of document.querySelectorAll('[data-theme-toggle]')) b.setAttribute('aria-label', t.darkMode)
    for (const a of document.querySelectorAll('[data-named]')) a.setAttribute('aria-label', t.back)
    $('plate').setAttribute('aria-label', t.plateAlt)
    document.querySelector('.switch')?.setAttribute('aria-label', t.prices)
    $('cells').setAttribute('aria-label', t.cellsAlt)
    for (const a of document.querySelectorAll<HTMLAnchorElement>('[data-site]')) a.href = SITE[lang] + (a.dataset.site ? `#${a.dataset.site}` : '')
    chart?.setLabels(labels())
    replayChart?.setLabels(labels())
    $('chart').setAttribute('aria-label', t.chartAlt)
    proof?.say()
    if (document.body.dataset.screen === 'end') renderEnd()
  }

  for (const b of document.querySelectorAll('[data-lang-toggle]'))
    b.addEventListener('click', () => {
      lang = lang === 'fr' ? 'en' : 'fr'
      store.set('lang', lang)
      translate()
    })
  const openGame = () => {
    level = readLadder(String(ladder.beaten)).chosen
    prepare(challenge?.seed ?? (store.get(`played.${rules}`) ? nextSeed() : FIRST_SEED), true)
  }
  const openLesson = () => prepare(LESSON_SEED, false, true)
  const play = () => go('#play', () => (store.get('taught') ? openGame() : openLesson()))
  $('play').addEventListener('click', play)
  $('made-play').addEventListener('click', play)
  $('lesson-again').addEventListener('click', openLesson)
  $('lesson-end').addEventListener('click', () => go('#play', openLesson))
  $('lesson-skip').addEventListener('click', endLesson)
  $('lesson-next').addEventListener('click', goOn)
  $('start').addEventListener('click', start)
  $('resume').addEventListener('click', start)
  for (const id of ['quit', 'lesson-home', 'brief-home']) $(id).addEventListener('click', () => go('', leave))
  for (const a of document.querySelectorAll<HTMLAnchorElement>('a[href="#"], a[href="#made"]'))
    a.addEventListener('click', (e) => {
      if (e.ctrlKey || e.metaKey || e.shiftKey) return
      e.preventDefault()
      const made = a.getAttribute('href') === '#made'
      go(made ? '#made' : '', made ? openMade : leave)
    })
  $('again').addEventListener('click', () => { level = finished?.level ?? level; prepare(finished?.seed ?? seed, false) })
  $('fresh').addEventListener('click', () => {
    challenge = null
    const opened = finished?.opened
    if (opened) level = opened
    prepare(nextSeed(), opened != null)
  })
  $('hold').addEventListener('click', pause)
  $('rerun').addEventListener('click', rerun)
  $('share').addEventListener('click', () => void share())
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause() })
  window.addEventListener('blur', pause)
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') pause() })

  // Light or dark: the system decides, until the reader does.
  const night = matchMedia('(prefers-color-scheme: dark)')
  let chosen = store.get('theme') // kept here too: storage may be blocked
  let worn: string | null = null
  const dress = () => {
    const theme = chosen === 'dark' || chosen === 'light' ? chosen : night.matches ? 'dark' : 'light'
    if (theme === worn) return
    worn = theme
    document.documentElement.dataset.theme = theme
    for (const b of document.querySelectorAll('[data-theme-toggle]')) b.setAttribute('aria-pressed', String(theme === 'dark'))
    repaint()
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', palette().paper)
    dispatchEvent(new Event('repaint'))
    chart?.draw()
    replayChart?.draw()
    if (finished) drawSeal($<HTMLCanvasElement>('seal'), finished.mine, finished.theirs, finished.won, money(lang, finished.state.euros))
  }
  night.addEventListener('change', dress)
  for (const b of document.querySelectorAll('[data-theme-toggle]'))
    b.addEventListener('click', () => { chosen = worn === 'dark' ? 'light' : 'dark'; store.set('theme', chosen); dress() })

  translate()
  dress()
  proof = showProof($<HTMLCanvasElement>('cells'), $<HTMLButtonElement>('verify'), $('verify-out'), () => ({ lang, t }))
  new ResizeObserver(() => { if (finished) drawSeal($<HTMLCanvasElement>('seal'), finished.mine, finished.theirs, finished.won, money(lang, finished.state.euros)) }).observe($('seal'))
  if (location.hash === '#made') openMade()
  else show('home')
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
