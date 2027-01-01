"""Crystal Plinko: twelve coin flips on the way down."""
import math
from typing import Any, Dict, List

from .core import RNG, Game, Quest, Refused, Trophy, chips, expected

# A crystal bounces left or right at each row with equal chance; the number of
# rights is the slot it lands in.
ROWS = 12
TABLES = {
    "low": [9, 3, 1.6, 1.3, 1.1, 1, 0.5, 1, 1.1, 1.3, 1.6, 3, 9],
    "medium": [29, 12, 5, 2, 1, 0.5, 0.3, 0.5, 1, 2, 5, 12, 29],
    "high": [160, 24, 8, 2, 0.7, 0.2, 0.2, 0.2, 0.7, 2, 8, 24, 160],
}


def odds() -> List[float]:
    return [math.comb(ROWS, k) / 2 ** ROWS for k in range(ROWS + 1)]


def drop(risk: str, rng=RNG) -> Dict[str, Any]:
    path = [rng.randrange(2) for _ in range(ROWS)]
    slot = sum(path)
    return {"path": path, "slot": slot, "pay": TABLES[risk][slot]}


def play(table, d):
    risk = str(d.get("risk") or "medium")
    if risk not in TABLES:
        raise Refused("Unknown risk level.")
    bet, _ = table.place(d.get("bet"))
    fall = drop(risk)
    payout = chips(bet, fall["pay"])
    facts = {"drops": 1, "plinko_5x": int(fall["pay"] >= 5), "edge": int(fall["slot"] in (0, ROWS))}
    return {**fall, "bet": bet, "payout": payout, "events": table.finish(bet, payout, fall["pay"], facts)}


def rules(table):
    chance = odds()
    return {"rows": ROWS, "tables": TABLES, "odds": chance,
            "returns": {k: expected(v, chance) for k, v in TABLES.items()}}


GAME = Game(
    id="plinko", name="Crystal Plinko", family="drops", world="aurora",
    tagline="Let crystals rain under the northern lights.",
    colors=("#b78aff", "#ecdfff", "#5a2bb3", "#17053a", "#6df3ff"),
    actions={"play": play}, rules=rules,
    trophies=(
        Trophy("drop", "First Drop", "Drop a crystal", "crystal", 50, lambda r: r.game == "plinko"),
        Trophy("hail", "Hailstorm", "Drop 100 crystals", "crystal", 250, lambda r: r.plays("plinko") >= 100),
        Trophy("edge", "Edge Case", "Land a crystal in an outside slot", "target", 750, lambda r: r.has("edge")),
    ),
    quests=(
        Quest("drops", "Drop 15 crystals in Crystal Plinko", "crystal", "drops", 15, 0),
        Quest("plinko5", "Land two crystals on 5× or better", "crystal", "plinko_5x", 2, 2),
    ),
)
