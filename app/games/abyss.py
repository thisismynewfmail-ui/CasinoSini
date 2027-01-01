"""Abyss: a submarine goes down. Send half the bet back up whenever you like, ride the rest."""
from .core import Game, Quest, Trophy
from .flight import Flight

FLIGHT = Flight(rate=0.12, cap=1000.0, edge=0.97, halves=True)


def rules(table):
    return {"rate": FLIGHT.rate, "max": FLIGHT.cap, "return": FLIGHT.edge, "halves": True}


GAME = Game(
    id="abyss", name="Abyss", family="flights", world="deep",
    tagline="Dive past the last of the light. Send half home, risk the rest.",
    colors=("#3aa0ff", "#cfe8ff", "#0d3f9a", "#00122e", "#7dffd8"),
    actions={"start": FLIGHT.start, "cashout": FLIGHT.cashout},
    rules=rules, resume=FLIGHT.resume, flight=FLIGHT,
    page=lambda rec: {"history": (rec.get("flights") or {}).get("abyss") or []},
    trophies=(
        Trophy("abyss-bell", "Diving Bell", "Send half your bet up in Abyss", "anchor", 50,
               lambda r: r.game == "abyss" and r.has("halved")),
        Trophy("abyss-midnight", "Midnight Zone", "Surface from Abyss at 4× or higher", "sub", 200,
               lambda r: r.game == "abyss" and r.facts.get("out", 0) >= 4),
        Trophy("abyss-trench", "Into the Trench", "Surface from Abyss at 25× or higher", "sub", 750,
               lambda r: r.game == "abyss" and r.facts.get("out", 0) >= 25),
    ),
    quests=(
        Quest("abyss-half", "Bank half in Abyss, 4 times", "anchor", "halved", 4, 0),
        Quest("abyss5", "Surface from Abyss at 5× or higher", "sub", "abyss_5x", 1, 2),
    ),
)
