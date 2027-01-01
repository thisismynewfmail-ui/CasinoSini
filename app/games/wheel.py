"""Fortune Wheel: twenty equal segments, three ways to paint them."""
from typing import Any, Dict

from .core import RNG, Game, Quest, Refused, Trophy, chips, expected

# Every segment is the same size, so a wheel's odds are just its segment counts.

WHEELS = {
    "steady": [1.5, 0, 1.2, 1.2, 0, 1.5, 1.2, 0, 1.2, 1.5,
               0, 1.2, 1.2, 1.5, 0, 1.2, 1.2, 0, 1.5, 2],
    "classic": [5, 0, 1.5, 0, 2, 0, 1, 0, 1.5, 0,
                2, 0, 1, 0, 1, 0, 3, 0, 1, 0],
    "wild": [10, 0, 0, 1.6, 0, 0, 3, 0, 0, 0,
             1.6, 0, 0, 0, 3, 0, 0, 0, 0, 0],
}


def spin(wheel: str, rng=RNG) -> Dict[str, Any]:
    segments = WHEELS[wheel]
    index = rng.randrange(len(segments))
    # Where inside the segment the pointer comes to rest (0..1), for the animation.
    return {"segment": index, "rest": 0.08 + 0.84 * rng.random(), "pay": segments[index]}


def play(table, d):
    wheel = str(d.get("wheel") or "classic")
    if wheel not in WHEELS:
        raise Refused("Unknown wheel.")
    bet, _ = table.place(d.get("bet"))
    turn = spin(wheel)
    payout = chips(bet, turn["pay"])
    facts = {"wheel_2x": int(turn["pay"] >= 2), "wheel_top": int(turn["pay"] == max(WHEELS[wheel]))}
    return {**turn, "bet": bet, "payout": payout, "events": table.finish(bet, payout, turn["pay"], facts)}


GAME = Game(
    id="wheel", name="Fortune Wheel", family="wheels", world="theater",
    tagline="Centre stage, house lights down, one big spin.",
    colors=("#ffcd57", "#fff1c4", "#a8600a", "#2e1600", "#ff4a5e"),
    actions={"play": play},
    rules=lambda table: {"wheels": WHEELS, "returns": {k: expected(v) for k, v in WHEELS.items()}},
    trophies=(Trophy("stage", "Centre Stage", "Hit the top prize on a Fortune Wheel", "wheel", 200,
                     lambda r: r.has("wheel_top")),),
    quests=(Quest("wheel2", "Land 2× or better on the Fortune Wheel, twice", "wheel", "wheel_2x", 2, 1),),
)
