"""Carnival Six: one tall wheel, six numbers to put chips on, and two kinds of boost.

A number pays itself times the chips on it: 42 chips back for one chip on 42. Landing on a
boost pays nothing yet. The chips stay down, the wheel goes again, and whatever it lands on
next is worth 2 or 7 times as much. The numbers are the divisors of 42 and each appears
42 / number times, so every number has exactly the same return.
"""
from fractions import Fraction
from typing import Any, Dict

from .core import RNG, Game, Quest, Refused, Trophy, as_int

NUMBERS = (2, 3, 6, 14, 21, 42)
BOOSTS = {"x2": 2, "x7": 7}
STACK = 2            # boosts that can stack in one round; the spin after that lands on a number or a 0

# Fifty-four equal segments, read clockwise. 0 pays nobody.
WHEEL = (42, 2, 3, 2, 6, 2, 3, "x2", 2, 3, 2, 14, 2, 3, 2, 6, 3, 2, 0, 2, 3, 2, 21, 3, 2, 6, 2, "x7",
         2, 3, 2, 6, 2, 3, 14, 2, 0, 3, 2, 6, 2, 3, "x2", 2, 21, 3, 2, 6, 3, 2, 14, 0, 6, 3)


def counts() -> Dict[Any, int]:
    return {v: WHEEL.count(v) for v in (*NUMBERS, 0, *BOOSTS)}


def spin(rng=RNG) -> Dict[str, Any]:
    """Spin until the wheel lands on a number or a 0. Every stop is reported in order."""
    chain, mult = [], 1
    while True:
        stops = [i for i, v in enumerate(WHEEL) if len(chain) < STACK or v not in BOOSTS]
        index = rng.choice(stops)
        chain.append({"segment": index, "rest": round(0.14 + 0.72 * rng.random(), 4)})
        value = WHEEL[index]
        if value not in BOOSTS:
            return {"chain": chain, "number": value, "mult": mult}
        mult *= BOOSTS[value]


def expected(number: int) -> Fraction:
    """Exact return of a chip on one number, boosts included."""
    n, hits = len(WHEEL), WHEEL.count(number)
    plain = n - sum(WHEEL.count(b) for b in BOOSTS)

    def from_here(mult: int, left: int) -> Fraction:
        if not left:
            return Fraction(hits * number * mult, plain)
        return Fraction(hits * number * mult, n) + sum(
            (Fraction(WHEEL.count(b), n) * from_here(mult * m, left - 1) for b, m in BOOSTS.items()), Fraction(0))

    return from_here(1, STACK)


def play(table, d):
    spots = d.get("spots")
    if not isinstance(spots, dict):
        raise Refused("Put a chip on a number first.")
    down: Dict[int, int] = {}
    for key, raw in spots.items():
        number, amount = as_int(key, "That number isn't on the wheel."), as_int(raw, "Use whole chips.")
        if number not in NUMBERS:
            raise Refused("That number isn't on the wheel.")
        if amount < 0:
            raise Refused("Use whole chips.")
        if amount:
            down[number] = down.get(number, 0) + amount
    if not down:
        raise Refused("Put a chip on a number first.")
    total = sum(down.values())
    table.place(total)
    result = spin()
    payout = down.get(result["number"], 0) * result["number"] * result["mult"]
    boosted = len(result["chain"]) - 1
    facts = {"carnival_spins": 1, "carnival_win": int(payout > 0), "carnival_boost": boosted,
             "carnival_boosted_win": int(payout > 0 and boosted > 0),
             "carnival_14": int(payout > 0 and result["number"] >= 14),
             "carnival_42": int(payout > 0 and result["number"] == 42)}
    seen = table.rec.setdefault("last_spins", {})
    seen["carnival"] = (seen.get("carnival") or [])[-17:] + [[result["number"], result["mult"]]]
    return {**result, "down": {str(k): v for k, v in down.items()}, "bet": total, "payout": payout,
            "events": table.finish(total, payout, payout / total, facts)}


def rules(table):
    return {"wheel": WHEEL, "numbers": NUMBERS, "boosts": BOOSTS, "stack": STACK,
            "counts": {str(k): v for k, v in counts().items()}, "return": float(expected(NUMBERS[0]))}


GAME = Game(
    id="carnival", name="Carnival Six", family="wheels", world="fair",
    tagline="Chips on the counter, lights on the midway. Pick your numbers.",
    colors=("#46f08a", "#d6ffe5", "#0a7a3c", "#00280f", "#ff4f7a"),
    actions={"play": play}, rules=rules,
    page=lambda rec: {"history": (rec.get("last_spins") or {}).get("carnival") or []},
    trophies=(
        Trophy("carnival_up", "Step Right Up", "Win a spin at Carnival Six", "ticket", 50,
               lambda r: r.has("carnival_win")),
        Trophy("carnival_boost", "Double Trouble", "Win at Carnival Six with a 2× or 7× in play", "ferris", 250,
               lambda r: r.has("carnival_boosted_win")),
        Trophy("carnival_42", "Top of the Wheel", "Win on 42 at Carnival Six", "crown", 750,
               lambda r: r.has("carnival_42")),
    ),
    quests=(
        Quest("carnival_spins", "Spin Carnival Six 12 times", "ferris", "carnival_spins", 12, 0),
        Quest("carnival_14", "Win on 14 or higher at Carnival Six", "ticket", "carnival_14", 1, 2),
    ),
)
