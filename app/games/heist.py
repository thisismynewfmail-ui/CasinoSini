"""Neon Heist: six reels, 4,096 ways, and an alarm that multiplies every win it hears.

Winning symbols blow apart, what was above them drops, and new ones fall in. Each win
in the same drop steps the alarm up. In The Vault it never steps back down.
"""
from bisect import bisect_right
from itertools import accumulate
from typing import Any, Dict, List, Optional, Sequence, Tuple

from .core import RNG, Game, Quest, Refused, Trophy

COLS, ROWS = 6, 4
WILD, VAULT = "wild", "vault"

# Pays for 3, 4, 5 and 6 reels in a row from the left, per way, as multiples of the bet.
PAYS: Dict[str, Tuple[float, float, float, float]] = {
    "keycard": (0.1, 0.15, 0.25, 0.5),
    "drill": (0.1, 0.15, 0.25, 0.5),
    "laser": (0.1, 0.15, 0.3, 0.6),
    "laptop": (0.1, 0.15, 0.3, 0.6),
    "van": (0.15, 0.3, 0.6, 1.5),
    "mask": (0.2, 0.4, 1.0, 2.5),
    "cash": (0.25, 0.6, 1.5, 5.0),
    "diamond": (0.4, 1.0, 3.0, 15.0),
}
SYMBOLS = list(PAYS) + [WILD, VAULT]

# How often each symbol falls on each reel. Every cell is drawn on its own.
WEIGHTS = {
    "keycard": (29, 5, 21, 17, 16, 16),
    "drill": (5, 28, 7, 14, 16, 16),
    "laser": (27, 6, 8, 16, 15, 15),
    "laptop": (5, 25, 24, 15, 15, 15),
    "van": (13, 7, 16, 12, 12, 12),
    "mask": (8, 14, 7, 10, 10, 11),
    "cash": (7, 8, 9, 8, 8, 8),
    "diamond": (4.5, 5, 5, 5, 5, 6),
    WILD: (0, 2, 2, 2, 2, 0),
    VAULT: (1.75, 1.75, 1.75, 1.75, 1.75, 1.75),
}
VAULT_WILDS = 3                       # the wild weight on reels 2 to 5 while The Vault is open

LADDER = (1, 2, 3, 5, 8)              # the alarm: first win, second win in the same drop, ...

# Three or more vaults open The Vault. The dial picks the number of free spins.
DIAL = {3: (8, 10, 12), 4: (12, 15, 18), 5: (20, 22, 25), 6: (30, 30, 30)}
MORE_SPINS = 4                        # for three more vaults inside
MAX_SPINS = 60


def _reels(wilds: Optional[float], vault: bool) -> List[List[float]]:
    """Running totals of the weights on each reel, for drawing by bisection."""
    out = []
    for c in range(COLS):
        w = [WEIGHTS[s][c] for s in SYMBOLS]
        if wilds and w[-2]:
            w[-2] = wilds
        if not vault:
            w[-1] = 0
        total = sum(w)
        out.append(list(accumulate(x / total for x in w)))
    return out


# [in The Vault][may a vault still land on this reel]
_DRAW = [[_reels(w, False), _reels(w, True)] for w in (None, VAULT_WILDS)]


def _fill(grid: List[List[Optional[str]]], rng, inside: bool) -> None:
    """Let new symbols fall into the gaps. A reel never shows more than one vault."""
    for c, reel in enumerate(grid):
        seen = VAULT in reel
        for r in range(ROWS - 1, -1, -1):
            if reel[r] is None:
                table = _DRAW[inside][not seen][c]
                reel[r] = SYMBOLS[min(bisect_right(table, rng.random()), len(SYMBOLS) - 1)]
                seen = seen or reel[r] == VAULT


def ways(grid: Sequence[Sequence[str]]) -> List[Dict[str, Any]]:
    """Every symbol that shows on three or more reels in a row from the left."""
    wins = []
    for symbol, pays in PAYS.items():
        cells, count, product = [], 0, 1
        for c, reel in enumerate(grid):
            here = [[c, r] for r in range(ROWS) if reel[r] == symbol or reel[r] == WILD]
            if not here:
                break
            cells += here
            product *= len(here)
            count += 1
        if count >= 3:
            wins.append({"symbol": symbol, "count": count, "ways": product, "cells": cells,
                         "pay": round(product * pays[count - 3], 4)})
    return wins


def _blow(grid: Sequence[Sequence[str]], wins: Sequence[Dict[str, Any]]) -> List[List[Optional[str]]]:
    """Take the winning symbols out and let the rest settle."""
    gone = {(c, r) for w in wins for c, r in w["cells"]}
    out: List[List[Optional[str]]] = []
    for c, reel in enumerate(grid):
        kept = [s for r, s in enumerate(reel) if (c, r) not in gone]
        out.append([None] * (ROWS - len(kept)) + kept)
    return out


def drop(rng=RNG, level: int = 0, inside: bool = False) -> Dict[str, Any]:
    """One full drop: every cascade in order, the last one with nothing left to win."""
    grid: List[List[Optional[str]]] = [[None] * ROWS for _ in range(COLS)]
    steps, total = [], 0.0
    while True:
        _fill(grid, rng, inside)
        wins = ways(grid)
        mult = LADDER[min(level, len(LADDER) - 1)]
        pay = round(sum(w["pay"] for w in wins) * mult, 4)
        steps.append({"grid": [list(reel) for reel in grid], "wins": wins, "mult": mult, "pay": pay})
        total += pay
        if not wins:
            break
        level += 1
        grid = _blow(grid, wins)
    vaults = [[c, r] for c in range(COLS) for r in range(ROWS) if grid[c][r] == VAULT]
    return {"steps": steps, "vaults": vaults, "level": min(level, len(LADDER) - 1), "pay": round(total, 4)}


def crack(vaults: int, rng=RNG) -> Dict[str, Any]:
    """Spin the dial, then play The Vault through."""
    won = rng.choice(DIAL[max(3, min(6, vaults))])
    left, level, total, spins = won, 0, 0.0, []
    while left > 0 and len(spins) < MAX_SPINS:
        left -= 1
        turn = drop(rng, level, True)
        level = turn["level"]
        turn["extra"] = MORE_SPINS if len(turn["vaults"]) >= 3 else 0
        left += turn["extra"]
        turn["left"] = left
        total += turn["pay"]
        spins.append(turn)
    return {"won": won, "spins": spins, "pay": round(total, 4)}


# ---- Odds ----

def first_drop_return() -> float:
    """Expected pay of the first drop alone, before any cascade, worked out exactly."""
    total = 0.0
    for symbol, pays in PAYS.items():
        mean, none = [], []
        for c in range(COLS):
            weight = sum(WEIGHTS[s][c] for s in SYMBOLS)
            p = (WEIGHTS[symbol][c] + WEIGHTS[WILD][c]) / weight
            # Fill a reel cell by cell: once a vault lands, the rest draw without one.
            v, q = WEIGHTS[VAULT][c] / weight, 1 - WEIGHTS[VAULT][c] / weight
            states = {(False, 0): 1.0}
            for _ in range(ROWS):
                after: Dict[Tuple[bool, int], float] = {}
                for (seen, n), chance in states.items():
                    hit = p / q if seen else p
                    branches = [((seen, n + 1), hit), ((seen, n), 1 - hit - (0 if seen else v))]
                    if not seen:
                        branches.append(((True, n), v))
                    for key, share in branches:
                        after[key] = after.get(key, 0) + chance * share
                states = after
            mean.append(sum(n * chance for (_, n), chance in states.items()))
            none.append(sum(chance for (_, n), chance in states.items() if n == 0))
        run = 1.0
        for c in range(COLS):
            run *= mean[c]
            if c >= 2:
                total += run * (none[c + 1] if c + 1 < COLS else 1) * pays[c - 2]
    return total


# ---- Actions ----

def offer(waiting: Dict[str, Any]) -> Dict[str, Any]:
    return {"bet": waiting["bet"], "vaults": waiting["vaults"],
            "dial": sorted(set(DIAL[max(3, min(6, waiting["vaults"]))]))}


def play(table, d):
    if table.open:
        raise Refused("The Vault is still waiting for you.", vault=offer(table.open))
    bet, _ = table.place(d.get("bet"))
    turn = drop()
    wins = len(turn["steps"]) - 1
    found = len(turn["vaults"])
    payout = table.pay(bet, turn["pay"])
    if found >= 3:
        table.open = {"bet": bet, "vaults": found}
    facts = {"heist_wins": wins, "heist_x3": int(wins >= 3), "heist_x8": int(wins >= 5),
             "heist_vault": int(found >= 3), "pending": int(found >= 3)}
    events = table.finish(bet, payout, turn["pay"], facts)
    return {**turn, "bet": bet, "payout": payout, "events": events,
            "vault": offer(table.open) if table.open else None}


def vault(table, d):
    if not table.open:
        raise Refused("There's no vault waiting.")
    waiting, table.open = table.open, None
    job = crack(waiting["vaults"])
    payout = table.pay(waiting["bet"], job["pay"])
    return {**job, "bet": waiting["bet"], "payout": payout,
            "events": table.finish(waiting["bet"], payout, job["pay"], bonus_round=True)}


# Measured over 16 million drops and 320,000 vaults drawn with the weights above.
RETURN = 0.958
VAULT_IN = 136


def rules(table):
    return {"pays": PAYS, "ladder": LADDER, "dial": DIAL, "more": MORE_SPINS,
            "return": RETURN, "vault_in": VAULT_IN, "ways": ROWS ** COLS}


GAME = Game(
    id="heist", name="Neon Heist", family="reels", world="heist",
    tagline="4,096 ways in. Every win sets the alarm a step higher.",
    colors=("#27e9ff", "#cbfaff", "#0a6f95", "#00202b", "#ff3d9a"),
    actions={"play": play, "vault": vault}, rules=rules, resume=offer,
    trophies=(
        Trophy("heist_in", "Inside Job", "Win a drop of Neon Heist", "mask", 50,
               lambda r: r.game == "heist" and r.won),
        Trophy("heist_vault", "Safecracker", "Open The Vault in Neon Heist", "vault", 250,
               lambda r: r.has("heist_vault")),
        Trophy("heist_x8", "Full Alarm", "Push the alarm to ×8 in a single drop of Neon Heist", "siren", 750,
               lambda r: r.has("heist_x8")),
    ),
    quests=(
        Quest("heist_wins", "Blow 12 wins apart in Neon Heist", "mask", "heist_wins", 12, 0),
        Quest("heist_x3", "Push the Neon Heist alarm to ×3", "siren", "heist_x3", 1, 1),
    ),
)
