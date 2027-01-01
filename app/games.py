"""Game rules, odds and outcomes.

Pure functions: no Flask, no files, no clock. Every result on the floor is drawn
here, on the server, before the browser starts animating it. Each function takes
an ``rng`` so the tests can run it from a fixed seed.

A "pay" is always a multiple of the bet, so 2.5 means a 10-chip bet returns 25.
"""
import math
import random
from typing import Any, Dict, List, Optional, Sequence, Tuple

RNG = random.SystemRandom()

GAMES = ("geniesgold", "crash", "mines", "plinko", "wheel")

GAME_NAMES = {
    "geniesgold": "Genie's Gold",
    "crash": "Aether Crash",
    "mines": "Gem Mines",
    "plinko": "Crystal Plinko",
    "wheel": "Fortune Wheel",
}


def chips(bet: int, pay: float) -> int:
    """Chips returned for a pay, rounded to the nearest whole chip."""
    return int(math.floor(bet * pay + 0.5 + 1e-9))


# ---------------------------------------------------------------------------
# Aether Crash
# ---------------------------------------------------------------------------
# The chance of reaching a multiplier m is CRASH_RETURN / m, so every cash-out
# target returns the same share of the bet on average.

CRASH_RETURN = 0.97
CRASH_RATE = 0.15          # multiplier = e ** (CRASH_RATE * seconds)
CRASH_MAX = 1000.0


def crash_point(rng=RNG) -> float:
    raw = CRASH_RETURN / (1.0 - rng.random())
    return max(1.0, min(CRASH_MAX, math.floor(raw * 100) / 100))


def crash_multiplier(seconds: float) -> float:
    return max(1.0, math.floor(math.exp(CRASH_RATE * max(0.0, seconds)) * 100) / 100)


def crash_seconds(multiplier: float) -> float:
    return math.log(max(1.0, multiplier)) / CRASH_RATE


# ---------------------------------------------------------------------------
# Gem Mines
# ---------------------------------------------------------------------------

MINES_TILES = 25
MINES_RETURN = 0.97
MINES_MAX_BOMBS = 24


def mines_chance(bombs: int, gems: int) -> float:
    """Chance of uncovering ``gems`` tiles in a row without hitting a bomb."""
    p = 1.0
    for i in range(gems):
        p *= (MINES_TILES - bombs - i) / (MINES_TILES - i)
    return p


def mines_multiplier(bombs: int, gems: int) -> float:
    if gems <= 0:
        return 1.0
    return math.floor(MINES_RETURN / mines_chance(bombs, gems) * 100 + 1e-9) / 100


def mines_board(bombs: int, rng=RNG) -> List[int]:
    return sorted(rng.sample(range(MINES_TILES), bombs))


# ---------------------------------------------------------------------------
# Crystal Plinko
# ---------------------------------------------------------------------------
# A crystal bounces left or right at each of 12 rows with equal chance; the
# number of rights is the slot it lands in.

PLINKO_ROWS = 12
PLINKO_TABLES = {
    "low": [9, 3, 1.6, 1.3, 1.1, 1, 0.5, 1, 1.1, 1.3, 1.6, 3, 9],
    "medium": [29, 12, 5, 2, 1, 0.5, 0.3, 0.5, 1, 2, 5, 12, 29],
    "high": [160, 24, 8, 2, 0.7, 0.2, 0.2, 0.2, 0.7, 2, 8, 24, 160],
}


def plinko_odds() -> List[float]:
    return [math.comb(PLINKO_ROWS, k) / 2 ** PLINKO_ROWS for k in range(PLINKO_ROWS + 1)]


def plinko_drop(risk: str, rng=RNG) -> Dict[str, Any]:
    path = [rng.randrange(2) for _ in range(PLINKO_ROWS)]
    slot = sum(path)
    return {"path": path, "slot": slot, "pay": PLINKO_TABLES[risk][slot]}


# ---------------------------------------------------------------------------
# Fortune Wheel
# ---------------------------------------------------------------------------
# Every segment is the same size, so a wheel's odds are just its segment counts.

WHEELS = {
    "steady": [1.5, 0, 1.2, 1.2, 0, 1.5, 1.2, 0, 1.2, 1.5,
               0, 1.2, 1.2, 1.5, 0, 1.2, 1.2, 0, 1.5, 2],
    "classic": [5, 0, 1.5, 0, 2, 0, 1, 0, 1.5, 0,
                2, 0, 1, 0, 1, 0, 3, 0, 1, 0],
    "wild": [10, 0, 0, 1.6, 0, 0, 3, 0, 0, 0,
             1.6, 0, 0, 0, 3, 0, 0, 0, 0, 0],
}


def wheel_spin(wheel: str, rng=RNG) -> Dict[str, Any]:
    segments = WHEELS[wheel]
    index = rng.randrange(len(segments))
    # Where inside the segment the pointer comes to rest (0..1), for the animation.
    return {"segment": index, "rest": 0.08 + 0.84 * rng.random(), "pay": segments[index]}


# ---------------------------------------------------------------------------
# Genie's Gold
# ---------------------------------------------------------------------------

SLOT_COLS, SLOT_ROWS = 5, 3

# Pays for 3, 4 and 5 of a kind on one line, left to right, as multiples of the bet.
SLOT_PAYS: Dict[str, Tuple[float, float, float]] = {
    "club": (0.4, 1.0, 3.0),
    "diamond": (0.4, 1.0, 3.0),
    "heart": (0.5, 1.2, 4.0),
    "spade": (0.5, 1.2, 4.0),
    "scorpion": (1.0, 3.0, 10.0),
    "sword": (1.0, 3.0, 10.0),
    "idol": (1.5, 6.0, 25.0),
    "chest": (2.5, 10.0, 50.0),
    "lamp": (5.0, 25.0, 200.0),
}
WILD, SCATTER = "wild", "scatter"
SLOT_SYMBOLS = list(SLOT_PAYS) + [WILD, SCATTER]

_SHORT = {"c": "club", "d": "diamond", "h": "heart", "s": "spade", "o": "scorpion",
          "w": "sword", "i": "idol", "t": "chest", "l": "lamp", "W": WILD, "*": SCATTER}


def _strip(code: str) -> List[str]:
    return [_SHORT[c] for c in code.replace(" ", "")]


# The physical reels. A spin picks one stop per reel and shows the three symbols
# from that stop, so what scrolls past in the window is the real strip.
SLOT_STRIPS = [
    _strip("cdhs oowd chit sdcw *hso ccdi whsl doct shwd *cih"),
    _strip("dhcs wWod scih tdwc hos* dcih swdl chtW oscd hiws"),
    _strip("hscd *owc dhWi schl dwot csdh *wio chsd tWcs hdow"),
    _strip("scdh iowc *dhs tcwd hWso cdli hscw dohc sitd owhW"),
    _strip("csdh wosc *tdi hcsw dohl scdi *hwc osdt hcwi dsho"),
]

PAYLINES = [
    (1, 1, 1, 1, 1), (0, 0, 0, 0, 0), (2, 2, 2, 2, 2), (0, 1, 2, 1, 0), (2, 1, 0, 1, 2),
    (0, 0, 1, 2, 2), (2, 2, 1, 0, 0), (1, 0, 0, 0, 1), (1, 2, 2, 2, 1), (1, 0, 1, 0, 1),
    (1, 2, 1, 2, 1), (0, 1, 0, 1, 0), (2, 1, 2, 1, 2), (0, 1, 1, 1, 0), (2, 1, 1, 1, 2),
    (1, 1, 0, 1, 1), (1, 1, 2, 1, 1), (0, 0, 1, 0, 0), (2, 2, 1, 2, 2), (0, 2, 0, 2, 0),
]

# Genie's Blessing: the genie turns this many symbols wild, never on the first reel.
BLESSING_WILDS = (2, 3)
BLESSING_CHANCE = 1 / 11
# Power Bet costs half a bet more. Lines still pay on the base bet; the extra buys
# a blessing on one spin in four and double the jackpot chance.
POWER_COST = 1.5
POWER_BLESSING_CHANCE = 1 / 4
POWER_JACKPOT_BOOST = 2

# Free spins. Three ways to take the same average value: see tests/test_games.py.
WISHES = {
    "plenty": {"name": "Wish of Plenty", "spins": 12, "mult": 2, "wilds": None},
    "power": {"name": "Wish of Power", "spins": 6, "mult": 4, "wilds": None},
    "magic": {"name": "Wish of Magic", "spins": 8, "mult": 1, "wilds": (1, 1, 2)},
}
WISH_SCALE = {3: 1.0, 4: 1.5, 5: 2.5}     # more scatters, more spins
WISH_RETRIGGER = 3                        # extra spins for 3+ scatters inside the feature
WISH_MAX_SPINS = 60

JACKPOT_TIERS = ("grand", "major", "minor", "mini")


def slot_window(stops: Sequence[int]) -> List[List[str]]:
    return [[strip[(stop + r) % len(strip)] for r in range(SLOT_ROWS)]
            for strip, stop in zip(SLOT_STRIPS, stops)]


def slot_lines(grid: Sequence[Sequence[str]]) -> List[Dict[str, Any]]:
    wins = []
    for n, rows in enumerate(PAYLINES):
        symbol = grid[0][rows[0]]
        if symbol not in SLOT_PAYS:
            continue
        count = 1
        while count < SLOT_COLS and grid[count][rows[count]] in (symbol, WILD):
            count += 1
        if count >= 3:
            wins.append({"line": n, "symbol": symbol, "count": count,
                         "pay": SLOT_PAYS[symbol][count - 3]})
    return wins


def _bless(grid: List[List[str]], rng, counts: Sequence[int]) -> List[List[int]]:
    cells = [[c, r] for c in range(1, SLOT_COLS) for r in range(SLOT_ROWS)
             if grid[c][r] not in (WILD, SCATTER)]
    chosen = sorted(rng.sample(cells, rng.choice(counts)))
    for c, r in chosen:
        grid[c][r] = WILD
    return chosen


def slot_spin(rng=RNG, blessing: float = BLESSING_CHANCE, mult: int = 1,
              counts: Sequence[int] = BLESSING_WILDS) -> Dict[str, Any]:
    stops = [rng.randrange(len(s)) for s in SLOT_STRIPS]
    grid = slot_window(stops)
    wilds = _bless(grid, rng, counts) if rng.random() < blessing else []
    lines = slot_lines(grid)
    scatters = [[c, r] for c in range(SLOT_COLS) for r in range(SLOT_ROWS) if grid[c][r] == SCATTER]
    return {"stops": stops, "grid": grid, "wilds": wilds, "lines": lines, "scatters": scatters,
            "pay": round(sum(w["pay"] for w in lines) * mult, 4)}


def wish_spins(wish: str, scatters: int) -> int:
    return int(round(WISHES[wish]["spins"] * WISH_SCALE[max(3, min(5, scatters))]))


def wish_play(wish: str, scatters: int, rng=RNG) -> Dict[str, Any]:
    """Play a whole free-spin feature and return every spin in order."""
    rule = WISHES[wish]
    left, spins, total = wish_spins(wish, scatters), [], 0.0
    while left > 0 and len(spins) < WISH_MAX_SPINS:
        left -= 1
        spin = slot_spin(rng, 1.0 if rule["wilds"] else 0.0, rule["mult"],
                         rule["wilds"] or BLESSING_WILDS)
        spin["extra"] = WISH_RETRIGGER if len(spin["scatters"]) >= 3 else 0
        left += spin["extra"]
        spin["left"] = left
        total += spin["pay"]
        spins.append(spin)
    return {"wish": wish, "spins": spins, "pay": round(total, 4)}


def jackpot_draw(tiers: Dict[str, Dict[str, Any]], bet: int, power: bool,
                 rng=RNG) -> Optional[str]:
    """One draw per paid spin. ``base_odds`` is "1 in N" for bets that qualify."""
    for tier in JACKPOT_TIERS:
        rule = tiers[tier]
        if bet < rule["min_bet"]:
            continue
        odds = max(1.0, rule["base_odds"] / (POWER_JACKPOT_BOOST if power else 1))
        if rng.random() * odds < 1:
            return tier
    return None


# ---------------------------------------------------------------------------
# Odds, worked out exactly from the tables above
# ---------------------------------------------------------------------------

def slot_line_return() -> float:
    """Expected line pay of one ordinary spin, as a share of the bet."""
    chance = [{s: strip.count(s) / len(strip) for s in SLOT_SYMBOLS} for strip in SLOT_STRIPS]
    total = 0.0
    for symbol, pays in SLOT_PAYS.items():
        hit = [chance[c][symbol] + chance[c][WILD] for c in range(SLOT_COLS)]
        hit[0] = chance[0][symbol]
        run3 = hit[0] * hit[1] * hit[2]
        total += run3 * (1 - hit[3]) * pays[0]
        total += run3 * hit[3] * (1 - hit[4]) * pays[1]
        total += run3 * hit[3] * hit[4] * pays[2]
    return total * len(PAYLINES)


def scatter_odds() -> Dict[int, float]:
    """Chance of seeing exactly n scatters on a spin."""
    dist = {0: 1.0}
    for strip in SLOT_STRIPS:
        n = len(strip)
        seen: Dict[int, float] = {}
        for stop in range(n):
            k = sum(strip[(stop + r) % n] == SCATTER for r in range(SLOT_ROWS))
            seen[k] = seen.get(k, 0) + 1 / n
        merged: Dict[int, float] = {}
        for a, pa in dist.items():
            for b, pb in seen.items():
                merged[a + b] = merged.get(a + b, 0) + pa * pb
        dist = merged
    return dist


def table_return(pays: Sequence[float], odds: Optional[Sequence[float]] = None) -> float:
    if odds is None:
        return sum(pays) / len(pays)
    return sum(p * q for p, q in zip(pays, odds))
