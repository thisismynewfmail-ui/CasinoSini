"""Genie's Gold: five reels, twenty lines, a genie who interferes, and three wishes."""
from typing import Any, Dict, List, Optional, Sequence, Tuple

from .core import RNG, Game, Quest, Refused, Trophy

COLS, ROWS = 5, 3

# Pays for 3, 4 and 5 of a kind on one line, left to right, as multiples of the bet.
PAYS: Dict[str, Tuple[float, float, float]] = {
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
SYMBOLS = list(PAYS) + [WILD, SCATTER]

_SHORT = {"c": "club", "d": "diamond", "h": "heart", "s": "spade", "o": "scorpion",
          "w": "sword", "i": "idol", "t": "chest", "l": "lamp", "W": WILD, "*": SCATTER}


def _strip(code: str) -> List[str]:
    return [_SHORT[c] for c in code.replace(" ", "")]


# The physical reels. A spin picks one stop per reel and shows the three symbols
# from that stop, so what scrolls past in the window is the real strip.
STRIPS = [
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


def window(stops: Sequence[int]) -> List[List[str]]:
    return [[strip[(stop + r) % len(strip)] for r in range(ROWS)]
            for strip, stop in zip(STRIPS, stops)]


def line_wins(grid: Sequence[Sequence[str]]) -> List[Dict[str, Any]]:
    wins = []
    for n, rows in enumerate(PAYLINES):
        symbol = grid[0][rows[0]]
        if symbol not in PAYS:
            continue
        count = 1
        while count < COLS and grid[count][rows[count]] in (symbol, WILD):
            count += 1
        if count >= 3:
            wins.append({"line": n, "symbol": symbol, "count": count,
                         "pay": PAYS[symbol][count - 3]})
    return wins


def _bless(grid: List[List[str]], rng, counts: Sequence[int]) -> List[List[int]]:
    cells = [[c, r] for c in range(1, COLS) for r in range(ROWS)
             if grid[c][r] not in (WILD, SCATTER)]
    chosen = sorted(rng.sample(cells, rng.choice(counts)))
    for c, r in chosen:
        grid[c][r] = WILD
    return chosen


def spin_reels(rng=RNG, blessing: float = BLESSING_CHANCE, mult: int = 1,
              counts: Sequence[int] = BLESSING_WILDS) -> Dict[str, Any]:
    stops = [rng.randrange(len(s)) for s in STRIPS]
    grid = window(stops)
    wilds = _bless(grid, rng, counts) if rng.random() < blessing else []
    lines = line_wins(grid)
    scatters = [[c, r] for c in range(COLS) for r in range(ROWS) if grid[c][r] == SCATTER]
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
        spin = spin_reels(rng, 1.0 if rule["wilds"] else 0.0, rule["mult"],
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


# ---- Odds, worked out exactly from the tables above ----

def line_return() -> float:
    """Expected line pay of one ordinary spin, as a share of the bet."""
    chance = [{s: strip.count(s) / len(strip) for s in SYMBOLS} for strip in STRIPS]
    total = 0.0
    for symbol, pays in PAYS.items():
        hit = [chance[c][symbol] + chance[c][WILD] for c in range(COLS)]
        hit[0] = chance[0][symbol]
        run3 = hit[0] * hit[1] * hit[2]
        total += run3 * (1 - hit[3]) * pays[0]
        total += run3 * hit[3] * (1 - hit[4]) * pays[1]
        total += run3 * hit[3] * hit[4] * pays[2]
    return total * len(PAYLINES)


def scatter_odds() -> Dict[int, float]:
    """Chance of seeing exactly n scatters on a spin."""
    dist = {0: 1.0}
    for strip in STRIPS:
        n = len(strip)
        seen: Dict[int, float] = {}
        for stop in range(n):
            k = sum(strip[(stop + r) % n] == SCATTER for r in range(ROWS))
            seen[k] = seen.get(k, 0) + 1 / n
        merged: Dict[int, float] = {}
        for a, pa in dist.items():
            for b, pb in seen.items():
                merged[a + b] = merged.get(a + b, 0) + pa * pb
        dist = merged
    return dist


# ---- Actions ----

def offer(wish: Dict[str, Any]) -> Dict[str, Any]:
    return {"bet": wish["bet"], "scatters": wish["scatters"], "options": [
        {"id": key, "name": rule["name"], "mult": rule["mult"], "wilds": bool(rule["wilds"]),
         "spins": wish_spins(key, wish["scatters"])} for key, rule in WISHES.items()]}


def play(table, d):
    if table.open:
        raise Refused("Your wish is still waiting.", wish=offer(table.open))
    power = bool(d.get("power"))
    bet, stake = table.place(d.get("bet"), POWER_COST if power else 1.0)
    pools = table.feed_jackpots(stake)
    turn = spin_reels(blessing=POWER_BLESSING_CHANCE if power else BLESSING_CHANCE)
    tier = jackpot_draw(table.jackpots, bet, power)
    jackpot = {"tier": tier, "amount": table.take_jackpot(tier)} if tier else None
    lines_paid = table.pay(bet, turn["pay"])
    payout = lines_paid + (jackpot["amount"] if jackpot else 0)
    facts = {"reels": 1, "blessings": int(bool(turn["wilds"])), "jackpot": int(bool(tier)),
             "wish": int(len(turn["scatters"]) >= 3), "pending": int(len(turn["scatters"]) >= 3)}
    if facts["wish"]:
        table.open = {"bet": bet, "scatters": len(turn["scatters"])}
    events = table.finish(stake, payout, payout / bet, facts, kind="jackpot" if jackpot else "win")
    return {**turn, "bet": bet, "stake": stake, "lines_paid": lines_paid, "payout": payout, "jackpot": jackpot,
            "wish": offer(table.open) if table.open else None, "pools": pools, "events": events}


def wish(table, d):
    choice = str(d.get("wish") or "")
    if choice not in WISHES:
        raise Refused("Pick one of the three wishes.")
    if not table.open:
        raise Refused("There's no wish waiting.")
    waiting, table.open = table.open, None
    feature = wish_play(choice, waiting["scatters"])
    payout = table.pay(waiting["bet"], feature["pay"])
    return {**feature, "bet": waiting["bet"], "payout": payout,
            "events": table.finish(waiting["bet"], payout, feature["pay"], bonus_round=True)}


def rules(table):
    return {
        "strips": STRIPS, "lines": PAYLINES, "pays": PAYS, "power_cost": POWER_COST,
        "blessing_in": round(1 / BLESSING_CHANCE), "power_blessing_in": round(1 / POWER_BLESSING_CHANCE),
        "wish_in": round(1 / sum(p for n, p in scatter_odds().items() if n >= 3)),
        "jackpots": table.jackpots, "pools": table.pools(), "feed": table.feed_pct,
    }


GAME = Game(
    id="geniesgold", name="Genie's Gold", family="reels", world="palace",
    tagline="Four jackpots, three wishes and a genie who can't help himself.",
    colors=("#ffc247", "#ffedb4", "#a75606", "#2c1500", "#2ee6c0"),
    actions={"play": play, "wish": wish}, rules=rules, resume=offer,
    trophies=(
        Trophy("lamp", "Rub the Lamp", "Spin Genie's Gold", "lamp", 50, lambda r: r.game == "geniesgold"),
        Trophy("blessed", "Blessed", "Receive a Genie's Blessing", "sparkle", 100, lambda r: r.has("blessings")),
        Trophy("wishes", "Three Wishes", "Set off free spins on Genie's Gold", "star", 200, lambda r: r.has("wish")),
        Trophy("jackpot", "Jackpot", "Win any progressive jackpot", "crown", 500, lambda r: r.has("jackpot")),
    ),
    quests=(
        Quest("reels", "Spin Genie's Gold 20 times", "lamp", "reels", 20, 0),
        Quest("blessing", "Get 2 Genie's Blessings", "lamp", "blessings", 2, 1),
    ),
)
