"""Lucky Cat: festival pachinko with a cat who throws the ball back."""
import math
from typing import Any, Dict, List

from .core import RNG, Game, Quest, Refused, Trophy, chips

# The ball meets a pin in each of ten rows and goes left or right with equal chance, so the
# pocket is the number of rights. A pocket marked AGAIN doubles the ball's multiplier and
# sends it back to the top. The sixth AGAIN in a row ends the chain and pays 64× itself.
ROWS = 10
AGAIN = None
CHAIN = 6
MODES: Dict[str, Dict[str, Any]] = {
    "evening": {"name": "Evening", "pockets": [8, 1.5, AGAIN, 1.1, 0.9, 0.5, 0.9, 1.1, AGAIN, 1.5, 8]},
    "festival": {"name": "Festival", "pockets": [9, 2, 1.2, 0.7, 0.4, AGAIN, 0.4, 0.7, 1.2, 2, 9]},
    "fever": {"name": "Fever", "pockets": [20, 2, AGAIN, 0.5, 0.3, AGAIN, 0.3, 0.5, AGAIN, 2, 20]},
}


def odds() -> List[float]:
    return [math.comb(ROWS, k) / 2 ** ROWS for k in range(ROWS + 1)]


def again_odds(mode: str) -> float:
    return sum(p for p, pay in zip(odds(), MODES[mode]["pockets"]) if pay is AGAIN)


def returns(mode: str) -> float:
    """Every throw is worth the same share of its multiplier, so the chain is a geometric sum."""
    once = sum(p * pay for p, pay in zip(odds(), MODES[mode]["pockets"]) if pay is not AGAIN)
    step = 2 * again_odds(mode)
    return once * sum(step ** n for n in range(CHAIN)) + step ** CHAIN


def launch(mode: str, rng=RNG) -> Dict[str, Any]:
    """One ball, thrown until it lands in a pocket that pays."""
    throws, mult = [], 1
    while True:
        path = [rng.randrange(2) for _ in range(ROWS)]
        pocket = sum(path)
        throws.append({"path": path, "pocket": pocket, "mult": mult})
        pay = MODES[mode]["pockets"][pocket]
        if pay is not AGAIN:
            return {"throws": throws, "again": len(throws) - 1, "golden": False, "pay": round(mult * pay, 4)}
        mult *= 2
        if len(throws) == CHAIN:
            return {"throws": throws, "again": CHAIN, "golden": True, "pay": mult}


def play(table, d):
    mode = str(d.get("mode") or "festival")
    if mode not in MODES:
        raise Refused("Unknown board.")
    bet, _ = table.place(d.get("bet"))
    ball = launch(mode)
    payout = chips(bet, ball["pay"])
    facts = {"cat_balls": 1, "cat_again": ball["again"], "cat_three": int(ball["again"] >= 3), "cat_golden": int(ball["golden"])}
    return {**ball, "bet": bet, "payout": payout, "events": table.finish(bet, payout, ball["pay"], facts)}


def rules(table):
    return {"rows": ROWS, "chain": CHAIN, "odds": odds(), "modes": {
        name: {**mode, "return": returns(name), "again": again_odds(name)} for name, mode in MODES.items()}}


GAME = Game(
    id="luckycat", name="Lucky Cat", family="drops", world="matsuri",
    tagline="Festival pachinko. Land on AGAIN and the cat throws it back at double.",
    colors=("#ff5f8f", "#ffd6e2", "#96184a", "#2e000f", "#ffd25a"),
    actions={"play": play}, rules=rules,
    trophies=(
        Trophy("cat_hello", "Paws Up", "Launch a ball in Lucky Cat", "cat", 50, lambda r: r.game == "luckycat"),
        Trophy("cat_three", "Beckoned", "Hit AGAIN three times with one ball", "bell", 250, lambda r: r.has("cat_three")),
        Trophy("cat_golden", "Golden Cat", "Hit AGAIN six times with one ball", "crown", 1000, lambda r: r.has("cat_golden")),
    ),
    quests=(
        Quest("cat_balls", "Launch 15 balls in Lucky Cat", "cat", "cat_balls", 15, 0),
        Quest("cat_again", "Hit AGAIN 5 times in Lucky Cat", "bell", "cat_again", 5, 1),
    ),
)
