"""Aether Crash: a rocket climbs until it doesn't."""
from .core import Game, Quest, Trophy
from .flight import Flight

FLIGHT = Flight(rate=0.15, cap=1000.0, edge=0.97)


def rules(table):
    return {"rate": FLIGHT.rate, "max": FLIGHT.cap, "return": FLIGHT.edge}


GAME = Game(
    id="crash", name="Aether Crash", family="flights", world="space",
    tagline="Ride the rocket past the moon. Get out before it goes.",
    colors=("#ff8f3f", "#ffdcb0", "#a33a05", "#2b0d00", "#6fd8ff"),
    actions={"start": FLIGHT.start, "cashout": FLIGHT.cashout},
    rules=rules, resume=FLIGHT.resume, flight=FLIGHT,
    page=lambda rec: {"history": (rec.get("flights") or {}).get("crash") or []},
    trophies=(
        Trophy("liftoff", "Liftoff", "Cash out of Aether Crash", "rocket", 50,
               lambda r: r.game == "crash" and r.payout > 0),
        Trophy("strato", "Stratosphere", "Cash out of Aether Crash at 5× or higher", "rocket", 150,
               lambda r: r.game == "crash" and r.pay >= 5),
        Trophy("moonshot", "Moonshot", "Cash out of Aether Crash at 10× or higher", "moon", 300,
               lambda r: r.game == "crash" and r.pay >= 10),
        Trophy("deepspace", "Deep Space", "Cash out of Aether Crash at 25× or higher", "planet", 750,
               lambda r: r.game == "crash" and r.pay >= 25),
    ),
    quests=(
        Quest("crash2", "Cash out of Aether Crash at 2× or higher, 3 times", "rocket", "crash_2x", 3, 1),
        Quest("crash5", "Cash out of Aether Crash at 5× or higher", "rocket", "crash_5x", 1, 2),
    ),
)
