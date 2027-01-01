"""The Orrery: three rings of planets stop one after another, and what they show multiplies.

The outer ring has dark houses between its planets. A dark house under the beam ends the
round; any planet keeps at least the bet, and the two inner rings can only raise it.
Three of the same body in line pay that body's alignment prize instead of the product.
"""
from collections import Counter
from itertools import product
from typing import Any, Dict, List

from .core import RNG, Game, Quest, Refused, Trophy, chips

BODIES = ("moon", "mars", "venus", "earth", "saturn", "sun")
DARK = "dark"

# Each ring is a list of equal houses, read clockwise. The letter is the body in it.
_LETTER = {"m": "moon", "r": "mars", "v": "venus", "e": "earth", "s": "saturn", "S": "sun", ".": DARK}
SKIES: Dict[str, Dict[str, Any]] = {
    "near": {
        "rings": ("m.r.s..m.v.r.S.m.e..", "mrmvmSmrmemvrs", "mrmvmSmems"),
        "pays": ({"moon": 1, "mars": 1, "venus": 1.5, "earth": 1.5, "saturn": 1.5, "sun": 2},
                 {"moon": 1, "mars": 1, "venus": 1, "earth": 1, "saturn": 1, "sun": 2},
                 {"moon": 1, "mars": 1, "venus": 1, "earth": 1.5, "saturn": 2, "sun": 3}),
        "aligned": {"moon": 3, "mars": 5, "venus": 8, "earth": 15, "saturn": 40, "sun": 120},
    },
    "far": {
        "rings": ("m..r..s.v..m..S..e..", "mrmrsmrmvrSmre", "mrmvmSmems"),
        "pays": ({"moon": 1, "mars": 1, "venus": 1, "earth": 1.5, "saturn": 1.5, "sun": 2},
                 {"moon": 1, "mars": 1, "venus": 1, "earth": 1, "saturn": 2, "sun": 3},
                 {"moon": 1, "mars": 1, "venus": 1, "earth": 1, "saturn": 1, "sun": 5}),
        "aligned": {"moon": 3, "mars": 5, "venus": 10, "earth": 25, "saturn": 75, "sun": 365},
    },
}


def houses(sky: str, ring: int) -> List[str]:
    return [_LETTER[c] for c in SKIES[sky]["rings"][ring]]


def reading(sky: str, bodies: List[str]) -> Dict[str, Any]:
    """What three bodies in line pay."""
    table = SKIES[sky]
    pays = [0 if b == DARK else table["pays"][ring][b] for ring, b in enumerate(bodies)]
    aligned = bodies[0] != DARK and len(set(bodies)) == 1
    pay = table["aligned"][bodies[0]] if aligned else pays[0] * pays[1] * pays[2]
    return {"bodies": bodies, "pays": pays, "aligned": aligned, "pay": pay}


def turn(sky: str, rng=RNG) -> Dict[str, Any]:
    rings = [houses(sky, r) for r in range(3)]
    stops = [rng.randrange(len(ring)) for ring in rings]
    return {"stops": stops, **reading(sky, [ring[i] for ring, i in zip(rings, stops)])}


def outcomes(sky: str) -> Counter:
    """How many of the equally likely stops lead to each pay."""
    return Counter(reading(sky, list(b))["pay"] for b in product(*(houses(sky, r) for r in range(3))))


def summary(sky: str) -> Dict[str, float]:
    spread = outcomes(sky)
    total = sum(spread.values())
    return {"return": sum(p * n for p, n in spread.items()) / total,
            "more": sum(n for p, n in spread.items() if p > 1) / total,
            "even": spread[1] / total, "nothing": spread[0] / total}


def play(table, d):
    sky = str(d.get("sky") or "near")
    if sky not in SKIES:
        raise Refused("Unknown sky.")
    bet, _ = table.place(d.get("bet"))
    result = turn(sky)
    payout = chips(bet, result["pay"])
    facts = {"orrery_lit": int(result["pay"] > 0), "orrery_aligned": int(result["aligned"]),
             "orrery_suns": int(result["aligned"] and result["bodies"][0] == "sun")}
    return {**result, "sky": sky, "bet": bet, "payout": payout,
            "events": table.finish(bet, payout, result["pay"], facts)}


def rules(table):
    return {"skies": {sky: {"rings": [houses(sky, r) for r in range(3)], "pays": t["pays"],
                            "aligned": t["aligned"], **summary(sky)} for sky, t in SKIES.items()}}


GAME = Game(
    id="orrery", name="The Orrery", family="wheels", world="observatory",
    tagline="Three rings of planets, one beam of starlight. What lines up, multiplies.",
    colors=("#8fa2ff", "#dfe5ff", "#2f3c9c", "#070c33", "#ffcf7a"),
    actions={"play": play}, rules=rules,
    trophies=(
        Trophy("orrery_light", "First Light", "Bring a planet under the beam in The Orrery", "planet", 50,
               lambda r: r.has("orrery_lit")),
        Trophy("orrery_line", "In Line", "Line up three of the same body in The Orrery", "orbit", 250,
               lambda r: r.has("orrery_aligned")),
        Trophy("orrery_suns", "Full Alignment", "Line up three suns in The Orrery", "burst", 1500,
               lambda r: r.has("orrery_suns")),
    ),
    quests=(
        Quest("orrery_lit", "Bring a planet under the beam in The Orrery 6 times", "planet", "orrery_lit", 6, 0),
        Quest("orrery_aligned", "Line up three alike in The Orrery", "orbit", "orrery_aligned", 1, 2),
    ),
)
