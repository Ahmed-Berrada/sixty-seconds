# Conventions

## Commands
- Engine: `cmake --preset gcc && cmake --build --preset gcc && ctest --preset gcc` (also `clang`, `sanitize`)
- Browser build: `scripts/build-wasm.sh`, then in `web/`: `npm run dev`, `npm test`, `npm run build && npm run e2e`
- Balance: in `lab/`, `uv run sixty-lab` and `uv run pytest`

## Rules
- The engine never reads a clock, uses no floating point, no `std::*_distribution`, no unordered container.
- The random draws of a step do not depend on the player: the same seed is the same minute.
- Any change to a rule or to `Params` bumps `kRulesVersion` once the game has been shared, and needs `sixty-lab` to pass. If a criterion fails, change the market, never the threshold.
- Robots only use what a player sees. `true_value` and `burst_starts` are for tests and the study.
- `web/src/first-minutes.txt` lists the minutes served against the first opponent: rewrite it with `uv run sixty-lab --pick` after any rule change, then check `FIRST_SEED` and `LESSON_SEED` in `main.ts`.
- `web/public/fingerprints.txt` is what g++ found: rewrite it with `build/gcc/sixty_fingerprint` after any rule change. The page replays it live and CI compares it.
- The chart is ours (`chart.ts`, sums in `picture.ts`): no chart library. Everything simulated is announced as simulated. No real company names.
- A host with a content policy must allow `'wasm-unsafe-eval'` in `script-src`, or the game does not start (e2e test).
- Colours and fonts live in `web/src/theme.css` only, in light and dark: the identity of ahmedberrada.com. Red and green always come with words. Every text exists in French and English.
