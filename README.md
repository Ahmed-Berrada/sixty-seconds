# Sixty Seconds

[![CI](https://github.com/Ahmed-Berrada/sixty-seconds/actions/workflows/ci.yml/badge.svg)](https://github.com/Ahmed-Berrada/sixty-seconds/actions/workflows/ci.yml)

**[Play one minute](https://ahmed-berrada.github.io/sixty-seconds/)** · in French or English, on a phone or a computer, nothing to install.

They sell, they buy, you stand in between. Buy a little lower, sell a little higher, and step away before the price jumps. You have one minute to beat a robot that plays the same minute.

When a crowd arrives, look which way it goes. If nearly everyone buys, the price is likely to jump up: move your prices away, and empty your stock if the jump would hurt it. If some buy while others sell, it is good business: come closer.

Behind it, an order book and a simulated market in C++20 run in your browser. No server, no market library, no chart library. Ahmed Berrada designed the game and the market model.

![A game in progress: people who buy above, people who sell below, the player's two prices in between and the path of the price](docs/game.png)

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

The engine uses integers only, its own random generator and no clock. What the player cannot influence is drawn first, on a separate stream. The page “How it is made” lets you check it: your browser replays the 400 games and compares each with [what g++ found](web/public/fingerprints.txt). A challenge link reopens the same minute the same way. The score in the link is only a claim, there is no server to check it.

**A book checked against a referee.** [`book.cpp`](engine/src/book.cpp) keeps orders in a pool, in lists by price, with ids that a late cancel cannot reuse. [Its test](engine/tests/book_test.cpp) plays 80,000 random operations against a second, naive book and compares the depth after each one.

**A balance that is measured, not guessed.** Robots play the game. The settings were chosen on some markets and checked on 1,000 others:

| Player | Ends above zero | Also beats the Rival | Median result |
|---|---|---|---|
| Touches nothing | 17 % | 3 % | −131 € |
| Presses at random | 0 % | 0 % | −225 € |
| Always near | 6 % | 1 % | −184 € |
| The Apprentice: goes far when the crowd goes one way, keeps its stock | 58 % | 27 % | +32 € |
| The Rival: also empties a stock that the jump would hurt | 89 % | | +73 € |
| The Master: faster, and near when the crowd goes both ways | 97 % | 65 % | +93 € |

The game must not be won without watching the crowd. Four blind rules once did well: emptying the stock at every turn (above zero 93 % of the time), coming and going with a stopwatch (78 %), coming near just after each jump (94 %), and counting the jumps (58 %). Each hole was closed by changing the market: emptying now has a price, crowds come at irregular times and last more or less long, a new one can follow a jump at once, and there are five to seven jumps. The study now plays 181 such rules. To win is to end above zero and ahead of the opponent: none of them beats any of the three robots more than one time in four. The best ones are plain bets: keep a large stock and hope that the next jump goes its way. They win about one time in five and lose money in the median. Arriving only for the last seconds used to be safe, since no jump came so late: now the last one may come with the bell.

The Apprentice is met on 300 minutes chosen in advance ([the list](web/src/first-minutes.txt)). They are kept when few of the blind rules win and when the Rival's play pays, so on those minutes these two results are a choice, not a discovery: the best rule wins 20 % of the time, the Rival's play always.

After the game, the page finds your two worst seconds and says what you held and who traded with you. When a crowd gave a sign, it also replays the same minute as if the player had left at that moment, and shows the difference when it would have helped.

## What is inside

| Part | Tools | What it does |
|---|---|---|
| `engine/` | C++20, no dependency | Limit order book (price, then time), simulated market, robots |
| `wasm/` | Emscripten 5.0.7 | The same engine in the browser, 27 kB |
| `web/` | strict TypeScript, Vite, Canvas 2D | The page and its chart, no framework and no server |
| `lab/` | Python 3.12, nanobind, NumPy, pandas, SQLite | Robots play a thousand markets to check the balance |

## Speed

| Measure | Result |
|---|---|
| A whole game: 6,000 steps, robot included | 2.8 ms |
| One book operation (add with matching, or cancel) | p50 30 to 50 ns, p99 70 to 100 ns, p99.9 110 to 150 ns |

Ryzen 7 7735HS, Ubuntu 24.04 under WSL2, g++ 13.3 `-O3`, one pinned core, one million operations on a book of about 400 orders, the range of six runs on a machine doing other work. Reading the clock alone takes 20 ns and is included. Run it with `cmake --preset bench && cmake --build --preset bench && taskset -c 2 build/bench/sixty_bench`.

## Limits

- The other market makers are simple. They refill the book around the true value and do not react to the player.
- The jumps, crowds and informed traders are a model, not a fit to real data. Six lasting one-way crowds out of seven announce a jump. Real order flow is far less clear.
- Emptying the stock is a sale to another dealer at a fixed cost, 10 cents a share. In a real market the cost depends on the book and on the size.
- The robots apply the strategy the lesson teaches, without a slip. Their win rates say the game can be won, not that people win as often.
- The 1,000 check markets are the same at every update, and the last settings were adjusted after reading them. On 1,000 markets never used before, every criterion held too: touching nothing ends above zero 19 % of the time, the Apprentice 56 %, the Rival 88 %.
- The blind rules are the ones we thought of. Another one may do better.

## Run it

The rules the code follows are in [CONTRIBUTING.md](CONTRIBUTING.md).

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

Designed by [Ahmed Berrada](https://github.com/Ahmed-Berrada). The butterfly is a closed orbit of Edward Lorenz's equations. Font: Figtree, SIL OFL.

## License

© 2026 Ahmed Berrada. All rights reserved. See [LICENSE](LICENSE).
