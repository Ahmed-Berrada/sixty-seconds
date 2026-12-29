"""Plays robots on many markets, stores every game in SQLite, checks the balance.

The settings were chosen on seeds below 10,000. The check uses seeds above one
million: they were not used to choose, but every change is checked on the same ones.
"""

import argparse
import sqlite3
import sys
from collections.abc import Callable, Sequence
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import pandas as pd

from sixty_lab import _engine as engine

CHECK_FROM = 1_000_001
# In the order of the engine's RobotKind.
ROBOTS = ["still", "near", "far", "keeper", "wary", "slow", "rival", "master", "masher", "contrary"]
QUERIES = Path(__file__).resolve().parent.parent / "queries"
MONEY = ["total", "spread", "adverse", "inventory", "exits"]
# The minutes served to a beginner, chosen by pick(): the page draws from this file.
PICKED = Path(__file__).resolve().parents[2] / "web" / "src" / "first-minutes.txt"
PICKED_COUNT = 300
# Rules that never look at the crowd. Testers won with three of them: emptying the
# stock at every turn, a stopwatch, then coming near just after each jump.
TRICKS = {
    f"{name} {size}+ {every}": (distance, size, every, 0, 0, 0, 0, 0, 0, 0)
    for distance, name in enumerate(["near", "normal", "far"])
    for size in range(1, 6)
    for every in (10, 30, 60, 150)
}
TRICKS |= {
    f"{name} until +{euros}": (distance, 0, 10, euros, 0, 0, 0, 0, 0, 0)
    for distance, name in enumerate(["near", "normal"])
    for euros in (5, 15, 30, 60)
}
TRICKS |= {
    f"clock {period} {share}% {size}+": (0, size, 10, 0, period, period * share // 100, 0, 0, 0, 0)
    for period in range(380, 561, 20)
    for share in (40, 55, 70)
    for size in (0, 1)
}
TRICKS |= {
    f"{name} {after / 100}s after a jump until +{euros}": (distance, 0, 10, euros, 0, 0, after, 0, 0, 0)
    for distance, name in enumerate(["near", "normal"])
    for after in (100, 150, 200, 250, 300)
    for euros in (0, 30, 50)
}
# Someone who counts the jumps, and stays near once all of them should be over.
TRICKS |= {
    f"near {after / 100}s after a jump, always from the {count}th": (0, 0, 10, 0, 0, 0, after, count, 0, 0)
    for after in (100, 150, 200)
    for count in (5, 6, 7)
}
# Blind bets: a large stock is kept, and the next jump decides. Anyone can try
# one, no market forbids it, so they have a limit of their own.
BETS = {
    f"{name}, hides from {size} lots": (distance, 0, 10, 0, 0, 0, 0, 0, size, 0)
    for distance, name in enumerate(["near", "normal"])
    for size in (2, 3, 4)
}
# Others wait for the end, when little can still go wrong.
LATE = {
    f"{name}, only from second {second}": (distance, 0, 10, 0, 0, 0, 0, 0, 0, round(second * 100))
    for distance, name in enumerate(["near", "normal"])
    for second in (50, 55, 57, 58.5)
}
RULES = TRICKS | BETS | LATE
Player = Callable[[int], tuple[int, ...]]


def players() -> dict[str, Player]:
    robots: dict[str, Player] = {
        name: (lambda seed, kind=kind: engine.play_robot(kind, seed)) for kind, name in enumerate(ROBOTS)
    }
    tricks: dict[str, Player] = {
        name: (lambda seed, trick=trick: engine.play_trick(*trick, seed)) for name, trick in RULES.items()
    }
    return robots | tricks


def run(seeds: Sequence[int]) -> pd.DataFrame:
    frames = []
    with ThreadPoolExecutor() as pool:
        for name, play in players().items():
            rows = np.array([r[:6] for r in pool.map(play, seeds)], dtype=np.int64)
            frame = pd.DataFrame(rows, columns=[*MONEY, "fills"])
            frame[MONEY] = frame[MONEY] / 2  # half ticks to euros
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
    for place, opponent in enumerate(["slow", "rival", "master"], start=1):
        won = totals.gt(0) & totals.gt(totals[opponent], axis=0)
        out.insert(place, f"beats {opponent} %", 100 * won.mean())
    for part in [*MONEY[1:], "fills"]:
        out[part] = by[part].mean()
    return out.round(1)


def verdicts(table: pd.DataFrame) -> dict[str, bool]:
    wins, beats, median = table["wins %"], table["beats rival %"], table["median"]
    tricks = table.loc[list(TRICKS)]
    # Stopping as soon as one is a little ahead often ends above zero, but beats nobody.
    lasting = [name for name in TRICKS if "until" not in name]
    return {
        "a player who does nothing loses at least 80 % of the time": wins["still"] <= 20,
        "staying far all along earns nothing": wins["far"] <= 1,
        "staying near all along loses": wins["near"] <= 20,
        "pressing at random almost never wins": wins["masher"] <= 10,
        "emptying the stock is not enough": wins["keeper"] <= 20,
        "no rule that ignores the crowd earns money": wins[lasting].max() <= 33,
        "no rule that ignores the crowd beats the first opponent": tricks["beats slow %"].max() <= 45,
        "no rule that ignores the crowd beats the second": tricks["beats rival %"].max() <= 10,
        "no blind bet or late start beats any opponent one time in four": table.loc[
            [*BETS, *LATE], ["beats slow %", "beats rival %", "beats master %"]
        ].max(axis=None)
        <= 25,
        "a blind bet loses in the median": median[list(BETS)].max() < 0,
        "doing the opposite of the lesson loses": wins["contrary"] <= 20,
        "a beginner who reads the crowd wins more often than not": wins["slow"] >= 55,
        "emptying at the right time pays": median["rival"] >= median["slow"] + 15,
        "the opponent earns money in the median": median["rival"] > 0,
        "the direction of the crowd matters": beats["master"] >= beats["wary"] + 10,
        "mastery shows": wins["master"] >= 75 and beats["master"] >= 55,
    }


def pick(count: int = PICKED_COUNT) -> list[int]:
    """Minutes for the first opponent: calm enough for a beginner, and no gift to a blind rule."""

    def euros(row: tuple[int, ...]) -> float:
        return row[0] / 2

    def fits(seed: int) -> bool:
        slow, rival, still = (
            euros(engine.play_robot(ROBOTS.index(name), seed)) for name in ("slow", "rival", "still")
        )
        if not (12 < slow < 45 and rival > slow + 45 and still < 0):
            return False
        won = sum(euros(engine.play_trick(*trick, seed)) > slow for trick in TRICKS.values())
        return won <= len(TRICKS) // 32

    found: list[int] = []
    first = 100_000
    with ThreadPoolExecutor() as pool:
        while len(found) < count:
            block = range(first, first + 1000)
            found += [seed for seed, good in zip(block, pool.map(fits, block), strict=True) if good]
            first += 1000
    return found[:count]


def first_minutes(seeds: Sequence[int]) -> tuple[pd.DataFrame, dict[str, bool]]:
    """The same rules, on the very minutes that the page serves."""
    table = summary(run(seeds))
    beats = table["beats slow %"]
    return table, {
        "first minutes: no blind rule beats the first opponent one time in four": beats[list(RULES)].max()
        <= 25,
        "first minutes: reading the crowd beats it nine times out of ten": beats["rival"] >= 90,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--markets", type=int, default=1000)
    parser.add_argument("--db", type=Path, default=Path("games.sqlite"))
    parser.add_argument("--pick", action="store_true", help="choose the first minutes again")
    args = parser.parse_args()

    if args.pick:
        PICKED.write_text("".join(f"{seed}\n" for seed in pick()))
        print(f"{PICKED_COUNT} minutes written to {PICKED}")
        return
    games = run(range(CHECK_FROM, CHECK_FROM + args.markets))
    with sqlite3.connect(args.db) as db:
        games.to_sql("games", db, if_exists="replace", index=False)
        table = summary(games)
        shown = table.loc[ROBOTS].to_string()
        print(f"{args.markets} markets per player, amounts in euros\n\n{shown}\n")
        best = table.loc[list(TRICKS)].nlargest(6, "beats slow %").to_string()
        print(f"The best of {len(TRICKS)} rules that ignore the crowd\n{best}\n")
        print(f"Blind bets and late starts\n{table.loc[[*BETS, *LATE]].to_string()}\n")
        for query in sorted(QUERIES.glob("*.sql")):
            print(f"{query.stem}\n{pd.read_sql_query(query.read_text(), db).to_string(index=False)}\n")
    served = [int(line) for line in PICKED.read_text().split()]
    first, more = first_minutes(served)
    print(f"The {len(served)} minutes served to a beginner\n{first.loc[ROBOTS].to_string()}\n")
    print(f"{first.loc[list(TRICKS)].nlargest(6, 'beats slow %').to_string()}\n")
    checks = verdicts(table) | more
    for rule, ok in checks.items():
        print("ok  " if ok else "FAIL", rule)
    sys.exit(0 if all(checks.values()) else 1)


if __name__ == "__main__":
    main()
