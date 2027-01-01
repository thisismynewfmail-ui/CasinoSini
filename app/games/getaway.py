"""Getaway: outrun the law down the coast road. Every ramp multiplies what you're carrying, if you clear it."""
import math

from .core import RNG, Game, Quest, Trophy
from .flight import Flight

# boost: how often it turns up. A ramp of b clears 1 time in b.
RAMPS = {1.25: 0.25, 1.5: 0.50, 2.0: 0.25}
FIRST, GAP = (3.6, 5.2), (5.5, 8.5)          # seconds to the first ramp, and between ramps


class Chase(Flight):
    def ramps(self, rng=RNG):
        out, at, height = [], rng.uniform(*FIRST), 0.0
        while self.rate * at + height < math.log(self.cap):
            boost = rng.choices(list(RAMPS), list(RAMPS.values()))[0]
            out.append([round(at, 2), boost])
            height += math.log(boost)
            at += rng.uniform(*GAP)
        return out


FLIGHT = Chase(rate=0.11, cap=1000.0, edge=0.97)


def rules(table):
    return {"rate": FLIGHT.rate, "max": FLIGHT.cap, "return": FLIGHT.edge,
            "ramps": RAMPS, "first": FIRST, "gap": GAP}


GAME = Game(
    id="getaway", name="Getaway", family="flights", world="sunset",
    tagline="Outrun the law down the coast road. Jump every ramp you dare.",
    colors=("#ff4fd8", "#ffd4f5", "#8f1278", "#2b0024", "#ffb02e"),
    actions={"start": FLIGHT.start, "cashout": FLIGHT.cashout},
    rules=rules, resume=FLIGHT.resume, flight=FLIGHT,
    page=lambda rec: {"history": (rec.get("flights") or {}).get("getaway") or []},
    trophies=(
        Trophy("getaway-clean", "Clean Getaway", "Take an exit in Getaway", "car", 50,
               lambda r: r.game == "getaway" and r.payout > 0),
        Trophy("getaway-air", "Big Air", "Clear 2 ramps in one Getaway and get out", "car", 250,
               lambda r: r.game == "getaway" and r.facts.get("jumps", 0) >= 2),
        Trophy("getaway-legend", "Most Wanted", "Clear 4 ramps in one Getaway and get out", "siren", 1000,
               lambda r: r.game == "getaway" and r.facts.get("jumps", 0) >= 4),
    ),
    quests=(
        Quest("getaway-jump", "Clear 3 ramps in Getaway and get out", "car", "jumps", 3, 1),
        Quest("getaway5", "Get away at 5× or higher", "siren", "getaway_5x", 1, 2),
    ),
)
