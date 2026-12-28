# Sixty Seconds

[![CI](https://github.com/Ahmed-Berrada/sixty-seconds/actions/workflows/ci.yml/badge.svg)](https://github.com/Ahmed-Berrada/sixty-seconds/actions/workflows/ci.yml)

**[Play one minute](https://ahmed-berrada.github.io/sixty-seconds/)** · in French or English, on a phone or a computer, nothing to install.

You make a market for one minute: buy a little lower, sell a little higher, keep the difference, and beat the robot playing the same minute. When a crowd arrives, look which way it goes. If everyone buys at once, the price is about to jump: step away. If some buy while others sell, it is rush hour and good business.

Behind it, an order book and a simulated market written from scratch in C++20 run in your browser. No server, no game library, no chart library.

![A game in progress: the market in blue, the player's two prices in orange with the result of each trade, the customers who buy and sell below](docs/game.png)

The market is simulated. No real money, no real company, no advice.

## Three things worth a look

**The same minute, trade for trade.** A seed and the player's moves define a game, and nothing else does.

```
seed + moves ──> engine ──┬─ g++
                          ├─ clang
                          ├─ clang + sanitizers
                          └─ WebAssembly ──> your browser
                 400 games, one fingerprint each, all equal or CI fails
```

The engine uses integers only, its own random generator and no clock. What the player cannot influence is drawn first, on a separate stream. The home page lets you check it: your browser replays the 400 games and compares each with [what g++ found](web/public/fingerprints.txt). A challenge link reopens the same minute the same way. The score in the link is only a claim, there is no server to check it.

**A book checked against a referee.** [`book.cpp`](engine/src/book.cpp) keeps orders in a pool, in lists by price, with ids that a late cancel cannot reuse. [Its test](engine/tests/book_test.cpp) plays 80,000 random operations against a second, naive book and compares the depth after each one.

**A balance that is measured, not guessed.** Robots play the game. The settings were chosen on some markets and checked on 300 others:

| Player | Ends above zero | Also beats the opponent | Median result |
|---|---|---|---|
| Never touches anything | 11 % | 4 % | −€132 |
| Presses buttons at random | 33 % | 25 % | −€82 |
| Stays as far as possible | 0 % | 0 % | €0 |
| Keeps the same distance all along, the two best of five | 50 to 54 % | 23 to 26 % | +€1 to +€6 |
| Steps back from every crowd | 41 % | 16 % | −€12 |
| Runs with the crowd, to hold its stock through the jump | 45 % | 25 % | −€13 |
| Reads the crowd, with slow fingers | 52 % | 30 % | +€8 |
| Reads the crowd, with a person's reflexes (the opponent) | 65 % | | +€32 |
| Reads the crowd, faster | 75 % | 53 % | +€66 |

Running with the crowd used to end above zero every time: a player could offer to buy above the market just before a jump. A dealer's prices now stay on their own side of the market, and that player is part of the check.

After the game, the page finds your two worst seconds and says what you held and who traded with you. When a crowd gave a sign, it also replays the same minute with wider prices from that moment, and shows the difference when it would have helped.

## What is inside

| Part | Tools | What it does |
|---|---|---|
| `engine/` | C++20, no dependency | Limit order book (price, then time), simulated market, robots |
| `wasm/` | Emscripten 5.0.7 | The same engine in the browser, 23 kB |
| `web/` | strict TypeScript, Vite, Canvas 2D | The page and its chart, no framework and no server |
| `lab/` | Python 3.12, nanobind, NumPy, pandas, SQLite | Robots play hundreds of markets to check the balance |

## Speed

| Measure | Result |
|---|---|
| A whole game: 6,000 steps, robot included | 2.8 ms |
| One book operation (add with matching, or cancel) | p50 30 ns, p99 70 ns, p99.9 110 ns |

Ryzen 7 7735HS, Ubuntu 24.04 under WSL2, g++ 13.3 `-O3`, one pinned core, one million operations on a book of about 400 orders. Reading the clock alone takes 20 ns and is included. Run it with `cmake --preset bench && cmake --build --preset bench && taskset -c 2 build/bench/sixty_bench`.

## Limits

- The other market makers are simple. They refill the book around the true value and do not react to the player.
- The jumps, bursts and informed traders are my model, not a fit to real data.
- The best robot applies the strategy the lesson teaches. Its win rate says the game is winnable, not that people win as often. Pressing at random, or picking a wide distance and never moving, still beats the opponent about one time in four: over one minute, luck counts.
- The 300 check markets are the same at every update. Several settings were tried on them, so they are not unseen. The final ones were then measured on 900 markets never used before: every criterion held, and the fast reader ended above zero 70 % of the time.
- One help is only in the page: prices shifted to clear a stock come back to the centre once it is empty. The robots do that by themselves.
- The crowd before a jump always goes its way. Real order flow is far less clear.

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

Designed by [Ahmed Berrada](https://github.com/Ahmed-Berrada). The curve on the home page is Benoît Mandelbrot's cartoon of a price series. Font: IBM Plex Sans, SIL OFL.
