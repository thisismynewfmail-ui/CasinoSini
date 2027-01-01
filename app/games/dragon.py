"""Dragon's Hoard: ten lines that pay both ways, and coins that wake what sleeps behind them.

Six or more coins wake the dragon. They lock in place, everything else spins, and the
dragon draws three breaths. Each new coin starts the breaths again.
"""
from math import comb
from typing import Any, Dict, List, Sequence, Tuple

from .core import RNG, Game, Quest, Trophy

COLS, ROWS, CELLS = 5, 3, 15
WILD, COIN = "wild", "coin"

# Pays for 3, 4 and 5 of a kind on a line, as multiples of the bet.
PAYS: Dict[str, Tuple[float, float, float]] = {
    "goblet": (0.5, 1.5, 5.0),
    "ring": (0.5, 1.5, 5.0),
    "dagger": (0.6, 2.0, 8.0),
    "horn": (0.6, 2.0, 8.0),
    "shield": (1.0, 4.0, 20.0),
    "helm": (2.0, 8.0, 40.0),
    "crown": (3.0, 15.0, 100.0),
    "egg": (5.0, 40.0, 300.0),
}
SYMBOLS = list(PAYS) + [WILD, COIN]
_SHORT = {"g": "goblet", "r": "ring", "d": "dagger", "h": "horn", "s": "shield",
          "m": "helm", "c": "crown", "e": "egg", "W": WILD, "o": COIN}


def _strip(code: str) -> List[str]:
    return [_SHORT[c] for c in code.replace(" ", "")]


STRIPS = [
    _strip("hsro gsrh dgch ersg hoog rdgr mdhg rdso dmcg mhrd"),
    _strip("hsrg mood gWhd msgr ogcs rdhg rode mrsh drhd Whgc"),
    _strip("dsrd shrg ooec mgcm drhs dhgd WghW ohrs hmrd gorg"),
    _strip("hrsW rdso ogmd Wmhr ohrc demd grod hgrc ghsg hsdg"),
    _strip("rhgc mdrh drog shdm srhg oodc rdgs rgeh ogrs hmdg"),
]

PAYLINES = [
    (1, 1, 1, 1, 1), (0, 0, 0, 0, 0), (2, 2, 2, 2, 2), (0, 1, 2, 1, 0), (2, 1, 0, 1, 2),
    (1, 0, 0, 0, 1), (1, 2, 2, 2, 1), (0, 0, 1, 2, 2), (2, 2, 1, 0, 0), (1, 0, 1, 2, 1),
]

# What a coin is worth, as a multiple of the bet, and how often.
COINS = ((1, 46), (2, 26), (3, 14), (5, 8), (10, 4), (20, 1.6), (50, 0.4))
WAKE = 6                          # coins it takes

# On one spin in thirteen the dragon stirs in its sleep and flicks coins onto the reels.
# One that lands on a coin forges it into double.
STIR_CHANCE = 1 / 13
STIR_COINS = (2, 3)

BREATHS = 3
COIN_CHANCE = 0.065               # for every empty place, on every breath
FORGE_CHANCE = 0.25               # a breath of fire that doubles one coin
HOARD = 500                       # for filling all fifteen


def window(stops: Sequence[int]) -> List[List[str]]:
    return [[strip[(stop + r) % len(strip)] for r in range(ROWS)] for strip, stop in zip(STRIPS, stops)]


def line_wins(grid: Sequence[Sequence[str]]) -> List[Dict[str, Any]]:
    """Runs of three or more from either end. Five of a kind counts once."""
    wins = []
    for n, rows in enumerate(PAYLINES):
        row = [grid[c][rows[c]] for c in range(COLS)]
        for side in (1, -1):
            cells = row[::side]
            symbol, count = cells[0], 1
            if symbol not in PAYS:
                continue
            while count < COLS and cells[count] in (symbol, WILD):
                count += 1
            if count >= 3 and not (count == COLS and side == -1):
                wins.append({"line": n, "side": side, "symbol": symbol, "count": count, "pay": PAYS[symbol][count - 3]})
    return wins


def _coin(rng) -> int:
    return rng.choices([v for v, _ in COINS], [w for _, w in COINS])[0]


def spin(rng=RNG) -> Dict[str, Any]:
    stops = [rng.randrange(len(s)) for s in STRIPS]
    grid = window(stops)
    values = {c * ROWS + r: _coin(rng) for c in range(COLS) for r in range(ROWS) if grid[c][r] == COIN}
    thrown = []
    if rng.random() < STIR_CHANCE:
        for cell in rng.sample(range(CELLS), rng.choice(STIR_COINS)):
            forged = cell in values
            values[cell] = values[cell] * 2 if forged else _coin(rng)
            grid[cell // ROWS][cell % ROWS] = COIN
            thrown.append([cell // ROWS, cell % ROWS, values[cell], int(forged)])
    lines = line_wins(grid)
    return {"stops": stops, "grid": grid, "thrown": thrown, "lines": lines,
            "coins": [[cell // ROWS, cell % ROWS, value] for cell, value in sorted(values.items())],
            "pay": round(sum(w["pay"] for w in lines), 4)}


def wake(coins: Sequence[Sequence[int]], rng=RNG) -> Dict[str, Any]:
    """Play the hoard through: every breath in order, and what the coins come to."""
    held = {c * ROWS + r: value for c, r, value in coins}
    breaths, left = [], BREATHS
    while left and len(held) < CELLS:
        new = {cell: _coin(rng) for cell in range(CELLS) if cell not in held and rng.random() < COIN_CHANCE}
        held.update(new)
        left = BREATHS if new else left - 1
        forge = None
        if rng.random() < FORGE_CHANCE:
            cell = rng.choice(sorted(held))
            held[cell] *= 2
            forge = [cell // ROWS, cell % ROWS, held[cell]]
        breaths.append({"new": [[cell // ROWS, cell % ROWS, v] for cell, v in new.items()], "forge": forge, "left": left})
    full = len(held) == CELLS
    total = sum(held.values())
    return {"breaths": breaths, "full": full, "coins": [[c // ROWS, c % ROWS, v] for c, v in sorted(held.items())],
            "hoard": HOARD if full else 0, "pay": total + (HOARD if full else 0)}


# ---- Odds, worked out exactly from the tables above ----

def coin_mean() -> float:
    return sum(v * w for v, w in COINS) / sum(w for _, w in COINS)


def line_return(thrown: int = 0) -> float:
    """Expected line pay with that many coins flicked onto random places."""
    clear = [comb(CELLS - n, thrown) / comb(CELLS, thrown) for n in range(COLS + 1)]    # n given places all untouched
    share = [{s: strip.count(s) / len(strip) for s in SYMBOLS} for strip in STRIPS]
    total = 0.0
    for symbol, pays in PAYS.items():
        for order in (range(COLS), range(COLS - 1, -1, -1)):
            hit = [share[c][symbol] + (share[c][WILD] if i else 0) for i, c in enumerate(order)]
            run = [1.0]
            for p in hit:
                run.append(run[-1] * p)
            total += (run[3] * clear[3] - run[4] * clear[4]) * pays[0] + (run[4] * clear[4] - run[5] * clear[5]) * pays[1]
        total += run[5] * clear[5] * pays[2]
    return total * len(PAYLINES)


def coin_odds() -> Dict[int, float]:
    """Chance of exactly n coins on the reels before the dragon does anything."""
    dist = {0: 1.0}
    for strip in STRIPS:
        n, after = len(strip), {}
        for stop in range(n):
            k = sum(strip[(stop + r) % n] == COIN for r in range(ROWS))
            for have, p in dist.items():
                after[have + k] = after.get(have + k, 0) + p / n
        dist = after
    return dist


def starts() -> Dict[Tuple[int, int], float]:
    """Chance of a spin ending with (coins, of which doubled by a throw)."""
    out: Dict[Tuple[int, int], float] = {}
    for n, p in coin_odds().items():
        out[n, 0] = out.get((n, 0), 0) + p * (1 - STIR_CHANCE)
        for k in STIR_COINS:
            for j in range(min(n, k) + 1):
                hyper = comb(n, j) * comb(CELLS - n, k - j) / comb(CELLS, k)
                if hyper:
                    key = (n + k - j, j)
                    out[key] = out.get(key, 0) + p * STIR_CHANCE / len(STIR_COINS) * hyper
    return out


def hoard_table() -> Dict[Tuple[int, int], Tuple[float, float, float]]:
    """For n coins and b breaths left: (a, b, full) where the feature is worth a × the coins
    now showing + b on average, and ends with every place filled with chance ``full``."""
    mean, out = coin_mean(), {}
    for b in range(BREATHS + 1):
        out[CELLS, b] = (1.0, float(HOARD), 1.0)
    for n in range(CELLS - 1, -1, -1):
        out[n, 0] = (1.0, 0.0, 0.0)
        for b in range(1, BREATHS + 1):
            a = k = full = 0.0
            for m in range(CELLS - n + 1):
                p = comb(CELLS - n, m) * COIN_CHANCE ** m * (1 - COIN_CHANCE) ** (CELLS - n - m)
                a2, k2, f2 = out[n + m, BREATHS] if m else out[n, b - 1]
                grow = 1 + FORGE_CHANCE / (n + m) if n + m else 1
                a += p * a2 * grow
                k += p * (a2 * grow * m * mean + k2)
                full += p * f2
            out[n, b] = (a, k, full)
    return out


def odds() -> Dict[str, float]:
    table, mean = hoard_table(), coin_mean()
    chance = value = full = 0.0
    for (n, doubled), p in starts().items():
        if n >= WAKE:
            a, k, f = table[n, BREATHS]
            chance += p
            value += p * (a * (n + doubled) * mean + k)
            full += p * f
    lines = line_return() * (1 - STIR_CHANCE) + STIR_CHANCE * sum(line_return(k) for k in STIR_COINS) / len(STIR_COINS)
    return {"lines": lines, "wake": chance, "wake_pay": value / chance, "full": full, "return": lines + value}


# ---- Actions ----

def play(table, d):
    bet, _ = table.place(d.get("bet"))
    turn = spin()
    awake = wake(turn["coins"]) if len(turn["coins"]) >= WAKE else None
    pay = turn["pay"] + (awake["pay"] if awake else 0)
    lines_paid = table.pay(bet, turn["pay"])
    payout = lines_paid + (awake["pay"] * bet if awake else 0)
    facts = {"dragon_coins": len(turn["coins"]), "dragon_wake": int(bool(awake)),
             "dragon_full": int(bool(awake and awake["full"]))}
    events = table.finish(bet, payout, pay, facts)
    return {**turn, "bet": bet, "lines_paid": lines_paid, "payout": payout, "awake": awake, "events": events}


_ODDS = odds()


def rules(table):
    return {"strips": STRIPS, "lines": PAYLINES, "pays": PAYS, "coins": COINS, "wake": WAKE, "hoard": HOARD,
            "breaths": BREATHS, "odds": _ODDS, "stir_in": round(1 / STIR_CHANCE), "coin_chance": COIN_CHANCE,
            "forge_in": round(1 / FORGE_CHANCE)}


GAME = Game(
    id="dragon", name="Dragon's Hoard", family="reels", world="lair",
    tagline="Six coins wake it. Fifteen empty the mountain.",
    colors=("#ff4a2e", "#ffd0b0", "#8f1404", "#2b0500", "#ffc940"),
    actions={"play": play}, rules=rules,
    trophies=(
        Trophy("dragon_in", "Tread Softly", "Spin Dragon's Hoard", "dragon", 50, lambda r: r.game == "dragon"),
        Trophy("dragon_wake", "It's Awake", "Wake the dragon", "dragon", 250, lambda r: r.has("dragon_wake")),
        Trophy("dragon_full", "The Whole Mountain", "Fill all fifteen places in Dragon's Hoard", "coins", 1500,
               lambda r: r.has("dragon_full")),
    ),
    quests=(
        Quest("dragon_coins", "Turn up 20 coins in Dragon's Hoard", "coins", "dragon_coins", 20, 0),
        Quest("dragon_wake", "Wake the dragon in Dragon's Hoard", "dragon", "dragon_wake", 1, 2),
    ),
)
