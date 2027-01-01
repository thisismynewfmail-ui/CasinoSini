"""Nova Drop: one comet, a field of stars, and some of the stars are about to blow."""
from typing import Any, Dict, List, Tuple

from .core import RNG, Game, Quest, Refused, Trophy, chips

# A comet passes one star in each row and swings left or right with equal chance; the
# number of rights is the well it ends in. A nova doesn't choose: it splits the comet and
# sends a piece each way. Every piece is paid by its well, and the number of pieces from
# one drop earns a shower prize on top (the highest one reached).
ROWS = 10


def _mirrored(left: List[Tuple[int, int]]) -> List[List[int]]:
    return [list(star) for star in sorted({(r, k) for r, k in left} | {(r, r - k) for r, k in left})]


BOARDS: Dict[str, Dict[str, Any]] = {
    "quiet": {
        "name": "Quiet",
        "novas": _mirrored([(2, 1), (6, 1), (8, 2), (9, 1)]),
        "wells": [20, 1.5, 0.7, 0.4, 0.2, 0.1, 0.2, 0.4, 0.7, 1.5, 20],
        "showers": [[4, 0.5], [6, 2], [8, 20]],
    },
    "bright": {
        "name": "Bright",
        "novas": _mirrored([(2, 1), (6, 1), (7, 0), (8, 2), (9, 1), (9, 2), (9, 3)]),
        "wells": [30, 2, 0.2, 0.1, 0.1, 0, 0.1, 0.1, 0.2, 2, 30],
        "showers": [[6, 0.5], [8, 1], [12, 15], [16, 100]],
    },
    "supernova": {
        "name": "Supernova",
        "novas": _mirrored([(0, 0), (6, 0), (7, 0), (7, 1), (8, 0), (8, 1), (8, 2), (9, 1), (9, 2)]),
        "wells": [6, 0.3, 0.1, 0.1, 0, 0, 0, 0.1, 0.1, 0.3, 6],
        "showers": [[8, 0.5], [12, 1.5], [16, 5], [24, 150]],
    },
}
_NOVAS = {name: {tuple(star) for star in board["novas"]} for name, board in BOARDS.items()}


def shower(board: str, comets: int) -> float:
    """The shower prize for this many comets from one drop."""
    return max([0] + [prize for need, prize in BOARDS[board]["showers"] if comets >= need])


def fall(board: str, rng=RNG, row: int = 0, star: int = 0) -> Dict[str, Any]:
    """One comet from here on: the way it swings at each star, then a well or a split in two."""
    path: List[int] = []
    while row < ROWS:
        if (row, star) in _NOVAS[board]:
            return {"path": path, "split": [fall(board, rng, row + 1, star), fall(board, rng, row + 1, star + 1)]}
        path.append(rng.randrange(2))
        star += path[-1]
        row += 1
    return {"path": path, "well": star}


def landings(comet: Dict[str, Any]) -> List[int]:
    """Every well this comet's pieces end in."""
    if "well" in comet:
        return [comet["well"]]
    return [well for piece in comet["split"] for well in landings(piece)]


def drop(board: str, rng=RNG) -> Dict[str, Any]:
    comet = fall(board, rng)
    ends = landings(comet)
    prize = shower(board, len(ends))
    return {"comet": comet, "comets": len(ends), "prize": prize,
            "pay": round(sum(BOARDS[board]["wells"][well] for well in ends) + prize, 4)}


# ---- Odds, worked out exactly by walking the board from the bottom up ----

def shower_odds(board: str) -> Dict[int, float]:
    """Chance of ending up with each number of comets."""
    below: List[Dict[int, float]] = [{1: 1.0} for _ in range(ROWS + 1)]
    for row in range(ROWS - 1, -1, -1):
        here = []
        for star in range(row + 1):
            left, right, out = below[star], below[star + 1], {}
            if (row, star) in _NOVAS[board]:
                for a, p in left.items():
                    for b, q in right.items():
                        out[a + b] = out.get(a + b, 0.0) + p * q
            else:
                for side in (left, right):
                    for n, p in side.items():
                        out[n] = out.get(n, 0.0) + p / 2
            here.append(out)
        below = here
    return dict(sorted(below[0].items()))


def well_rate(board: str) -> List[float]:
    """Average number of comets reaching each well, per drop."""
    rates = []
    for well in range(ROWS + 1):
        below = [1.0 if k == well else 0.0 for k in range(ROWS + 1)]
        for row in range(ROWS - 1, -1, -1):
            below = [(below[k] + below[k + 1]) * (1 if (row, k) in _NOVAS[board] else 0.5) for k in range(row + 1)]
        rates.append(below[0])
    return rates


def returns(board: str) -> float:
    wells = sum(rate * pay for rate, pay in zip(well_rate(board), BOARDS[board]["wells"]))
    return wells + sum(p * shower(board, n) for n, p in shower_odds(board).items())


def play(table, d):
    board = str(d.get("board") or "bright")
    if board not in BOARDS:
        raise Refused("Unknown sky.")
    bet, _ = table.place(d.get("bet"))
    result = drop(board)
    payout = chips(bet, result["pay"])
    n = result["comets"]
    facts = {"nova_drops": 1, "nova_8": int(n >= 8), "nova_12": int(n >= 12), "nova_24": int(n >= 24)}
    return {**result, "bet": bet, "payout": payout, "events": table.finish(bet, payout, result["pay"], facts)}


def rules(table):
    def reach(board: str, need: int) -> float:
        return sum(p for n, p in shower_odds(board).items() if n >= need)
    return {"rows": ROWS, "boards": {name: {
        **board, "return": returns(name), "rates": well_rate(name),
        "most": max(shower_odds(name)), "average": sum(n * p for n, p in shower_odds(name).items()),
        "reach": [reach(name, need) for need, _ in board["showers"]],
    } for name, board in BOARDS.items()}}


GAME = Game(
    id="nova", name="Nova Drop", family="drops", world="nebula",
    tagline="One comet goes in. Hit a nova and a whole shower comes out.",
    colors=("#d06bff", "#f3d9ff", "#6a1fa8", "#22003a", "#ffb35c"),
    actions={"play": play}, rules=rules,
    trophies=(
        Trophy("nova_first", "Comet Watcher", "Drop a comet in Nova Drop", "comet", 50, lambda r: r.game == "nova"),
        Trophy("nova_shower", "Meteor Shower", "Make 12 comets from one drop", "comet", 300, lambda r: r.has("nova_12")),
        Trophy("nova_storm", "Hypernova", "Make 24 comets from one drop", "burst", 1000, lambda r: r.has("nova_24")),
    ),
    quests=(
        Quest("nova_drops", "Drop 15 comets in Nova Drop", "comet", "nova_drops", 15, 0),
        Quest("nova_8", "Make 8 comets from one drop, 3 times", "burst", "nova_8", 3, 2),
    ),
)
