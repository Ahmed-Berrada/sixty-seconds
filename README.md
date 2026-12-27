# Sixty Seconds

**[Play one minute](https://ahmed-berrada.github.io/sixty-seconds/)** · in French or English, on a phone or a computer, nothing to install.

You are the dealer. You buy a share from customers a little lower, sell it to them a little higher, and keep the difference. Some of them know more than you do. When a crowd arrives, look which way it goes: if everyone buys at once, the price may be about to jump; if some buy while others sell, it is just rush hour and good business. A robot plays the same minute next to you. To win, end above it and above zero.

The first visit starts with a short lesson: a simulated market that stops at each new idea.

![A game in progress: the market in blue, the player's two prices in orange, the customers who buy and sell below](docs/game.png)

> **Status: version 1, finished, December 2026.** The game is online and complete.

The market is simulated. No real money, no real company, no advice.

## What is inside

| Part | Tools | What it does |
|---|---|---|
| `engine/` | C++20, no dependency | Limit order book (price, then time), simulated market, robots |
| `wasm/` | Emscripten 5.0.7 | The same engine in the browser, 21 kB |
| `web/` | strict TypeScript, Vite, [Lightweight Charts™](https://www.tradingview.com/) | The page, no framework and no server |
| `lab/` | Python 3.12, nanobind, NumPy, pandas, SQLite | Robots play hundreds of markets to check the balance |

## Three things worth a look

**The same minute, bit for bit.** A seed and the player's moves define a game. The engine uses integers only, its own random generator and no clock. What the player cannot influence is drawn first, on a separate stream. CI plays 200 games with g++, clang, clang with sanitizers and WebAssembly, and fails if a single trade differs. This is what lets a "beat my score" link reopen the same minute on another device. The score in the link is only a claim: there is no server to check it.

**The result adds up.** Profit is split into spread earned, adverse selection (how the market moved in the second after each trade) and inventory. The three parts equal the total exactly, checked on 300 games with random moves.

**The balance is measured, not guessed.** The settings were chosen on seeds below 10,000 and checked on 300 markets they had never seen:

| Player | Ends above zero | Also beats the opponent | Median result |
|---|---|---|---|
| Never touches anything | 18 % | 10 % | −€138 |
| Presses buttons at random | 28 % | 21 % | −€118 |
| Stays as far as possible | 0 % | 0 % | €0 |
| Steps back from every crowd | 38 % | 21 % | −€36 |
| Reads the crowd, with a person's reflexes (the opponent) | 52 % | | +€3 |
| Reads the crowd, faster | 64 % | 46 % | +€50 |

The robots see trades late and press one button at a time, like a person.

In the first version, stepping back from every crowd ended above zero 98 % of the time, so following the on-screen advice was enough, and pressing at random did so 41 % of the time. The advice is gone and the market now asks for a judgement.

**The worst moment is explained by replaying it.** The page finds your two worst seconds, says what you held and who traded with you, then replays the same minute with wider prices from the moment the crowd gave the sign.

`lab/queries/` holds the SQL that finds the hardest markets and what reading the crowd is worth.

## Speed

| Measure | Result |
|---|---|
| A whole game: 6,000 steps, robot included | 2.4 ms |
| One book operation (add with matching, or cancel) | p50 30 ns, p99 60 ns, p99.9 100 ns |

Ryzen 7 7735HS, Ubuntu 24.04 under WSL2, g++ 13.3 `-O3`, one pinned core, one million operations on a book of about 400 orders. Reading the clock alone takes 20 ns and is included. Run it with `cmake --preset bench && cmake --build --preset bench && build/bench/sixty_bench`.

## Limits

- The other market makers are simple. They refill the book around the true value and do not react to the player.
- The jumps, bursts and informed traders are my model, not a fit to real data.
- The best robot applies the strategy the lesson teaches. Its win rate says the game is winnable, not that people win as often. Pressing at random still beats the opponent about one time in five: over one minute, luck counts.

## Run it

```bash
cmake --preset gcc && cmake --build --preset gcc && ctest --preset gcc
```

```bash
scripts/build-wasm.sh && cd web && npm ci && npm run dev
```

```bash
cd lab && uv run sixty-lab
```

The first needs CMake, Ninja and g++ 13; the second Emscripten 5.0.7 (`EMSDK` set) and Node 22; the third [uv](https://docs.astral.sh/uv/).

## Credits

Designed by [Ahmed Berrada](https://github.com/Ahmed-Berrada). The curve on the home page is Benoît Mandelbrot's cartoon of a price series. Chart by TradingView Lightweight Charts™, Apache 2.0. Font: IBM Plex Sans, SIL OFL.
