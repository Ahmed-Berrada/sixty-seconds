"""Plays robots on many markets, stores every game in SQLite, checks the balance.

The settings were chosen on seeds below 10,000. The check uses seeds above one
million: they were not used to choose, but every change is checked on the same ones.
"""

import argparse
import sqlite3
import sys
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import pandas as pd

from sixty_lab import _engine as engine

CHECK_FROM = 1_000_001
QUERIES = Path(__file__).resolve().parent.parent / "queries"
Player = Callable[[int], tuple[int, ...]]


def players() -> dict[str, Player]:
    fixed = {
        f"width {ticks}": (lambda seed, i=i: engine.play_fixed(i, seed))
        for i, ticks in enumerate(engine.WIDTHS)
    }
    robots = {
        "still": lambda seed: engine.play_robot(0, seed),
        "distant": lambda seed: engine.play_robot(1, seed),
        "balanced": lambda seed: engine.play_robot(2, seed),
        "attentive": lambda seed: engine.play_robot(3, seed),
        "reader": lambda seed: engine.play_robot(4, seed),
        "apprentice": lambda seed: engine.play_robot(5, seed),
        "slow reader": lambda seed: engine.play_slow(seed),
        "masher": lambda seed: engine.play_robot(6, seed),
        "chaser": lambda seed: engine.play_robot(7, seed),
    }
    return robots | fixed


def run(markets: int, first_seed: int = CHECK_FROM) -> pd.DataFrame:
    seeds = range(first_seed, first_seed + markets)
    frames = []
    with ThreadPoolExecutor() as pool:
        for name, play in players().items():
            rows = np.array([r[:5] for r in pool.map(play, seeds)], dtype=np.int64)
            frame = pd.DataFrame(rows, columns=["total", "spread", "adverse", "inventory", "fills"])
            money = ["total", "spread", "adverse", "inventory"]
            frame[money] = frame[money] / 2  # half ticks to euros
            frame.insert(0, "seed", list(seeds))
            frame.insert(0, "player", name)
            frames.append(frame)
    return pd.concat(frames, ignore_index=True)


def summary(games: pd.DataFrame) -> pd.DataFrame:
    by = games.groupby("player", sort=False)
    out = by["total"].quantile([0.1, 0.5, 0.9]).unstack().set_axis(["p10", "median", "p90"], axis=1)
    out.insert(0, "wins %", by["total"].apply(lambda t: 100 * (t > 0).mean()))
    # The rule of the game: end above zero and above the opponent, on the same market.
    totals = games.pivot(index="seed", columns="player", values="total")
    won = totals.gt(0) & totals.gt(totals["apprentice"], axis=0)
    out.insert(1, "victory %", 100 * won.mean())
    for part in ["spread", "adverse", "inventory", "fills"]:
        out[part] = by[part].mean()
    return out.round(1)


def verdicts(table: pd.DataFrame) -> dict[str, bool]:
    fixed = table[table.index.str.startswith("width")]
    return {
        "a still player loses at least 80 % of the time": table.loc["still", "wins %"] <= 20,
        "a player who stays very far earns nothing in the median": table.loc["distant", "median"] <= 0,
        "a player who reads the trades wins at least 60 % of the time": table.loc["reader", "wins %"] >= 60,
        "the opponent shown during the game earns money in the median": table.loc["apprentice", "median"] > 0,
        "stepping back at every burst is not enough": table.loc["attentive", "wins %"] <= 50,
        "reading the crowd pays even with slow fingers": table.loc["slow reader", "wins %"] >= 40,
        "running with the crowd does not pay": table.loc["chaser", "median"] <= 0,
        "pressing at random beats the opponent at most one time in three": table.loc["masher", "victory %"]
        <= 33.4,
        "a fixed distance beats the opponent at most one time in three": fixed["victory %"].max() <= 33.4,
        "reading the trades beats it far more often": table.loc["reader", "victory %"]
        >= fixed["victory %"].max() + 10,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--markets", type=int, default=300)
    parser.add_argument("--db", type=Path, default=Path("games.sqlite"))
    args = parser.parse_args()

    games = run(args.markets)
    with sqlite3.connect(args.db) as db:
        games.to_sql("games", db, if_exists="replace", index=False)
        table = summary(games)
        print(f"{args.markets} markets per player, amounts in euros\n\n{table.to_string()}\n")
        for query in sorted(QUERIES.glob("*.sql")):
            print(f"{query.stem}\n{pd.read_sql_query(query.read_text(), db).to_string(index=False)}\n")
    checks = verdicts(table)
    for rule, ok in checks.items():
        print("ok  " if ok else "FAIL", rule)
    sys.exit(0 if all(checks.values()) else 1)


if __name__ == "__main__":
    main()
