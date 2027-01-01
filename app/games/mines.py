"""Gem Mines: twenty-five tiles, some number of bombs, and when to stop."""
import math
import secrets
from typing import Any, Dict, List, Optional

from .core import RNG, Game, Quest, Refused, Trophy, as_int, chips

TILES = 25
RETURN = 0.97
MAX_BOMBS = 24


def chance(bombs: int, gems: int) -> float:
    """Chance of uncovering ``gems`` tiles in a row without hitting a bomb."""
    p = 1.0
    for i in range(gems):
        p *= (TILES - bombs - i) / (TILES - i)
    return p


def multiplier(bombs: int, gems: int) -> float:
    if gems <= 0:
        return 1.0
    return math.floor(RETURN / chance(bombs, gems) * 100 + 1e-9) / 100


def board(bombs: int, rng=RNG) -> List[int]:
    return sorted(rng.sample(range(TILES), bombs))


def ladder(bombs: int) -> List[float]:
    return [multiplier(bombs, n) for n in range(1, TILES - bombs + 1)]


def view(r: Dict[str, Any]) -> Dict[str, Any]:
    """The round as the player may see it: never where the bombs are."""
    gems, bombs = len(r["gems"]), r["bombs"]
    left = TILES - bombs - gems
    return {
        "round": r["id"], "bet": r["bet"], "bombs": bombs, "gems": r["gems"],
        "pay": multiplier(bombs, gems),
        "payout": chips(r["bet"], multiplier(bombs, gems)) if gems else 0,
        "next_pay": multiplier(bombs, gems + 1) if left else None,
        "safe": round(left / (TILES - gems), 4),
    }


def start(table, d):
    bombs = as_int(d.get("bombs"), "Pick how many bombs to hide.")
    if not 1 <= bombs <= MAX_BOMBS:
        raise Refused(f"Pick 1 to {MAX_BOMBS} bombs.")
    if table.open:
        raise Refused("You have a board in play.", open=view(table.open))
    bet, _ = table.place(d.get("bet"))
    table.open = {"id": secrets.token_hex(8), "bet": bet, "bombs": bombs, "board": board(bombs), "gems": []}
    return view(table.open)


def _end(table, hit: Optional[int]) -> Dict[str, Any]:
    r, table.open = table.open, None
    gems = len(r["gems"])
    pay = 0 if hit is not None else multiplier(r["bombs"], gems)
    payout = table.pay(r["bet"], pay) if pay else 0
    sweep = hit is None and gems == TILES - r["bombs"]
    facts = {"gems": gems, "mines_5": int(hit is None and gems >= 5), "sweep": int(sweep)}
    return {"over": True, "hit": hit, "board": r["board"], "gems": r["gems"], "pay": pay,
            "payout": payout, "bet": r["bet"], "sweep": sweep,
            "events": table.finish(r["bet"], payout, pay, facts)}


def reveal(table, d):
    r = table.open
    if not r or r["id"] != d.get("round"):
        raise Refused("That board is finished.")
    tile = as_int(d.get("tile"), "Pick a tile.")
    if not 0 <= tile < TILES or tile in r["gems"]:
        raise Refused("Pick an uncovered tile.")
    if tile in r["board"]:
        return _end(table, tile)
    r["gems"].append(tile)
    if len(r["gems"]) == TILES - r["bombs"]:
        return {**_end(table, None), "tile": tile}
    return {"over": False, "tile": tile, **view(r)}


def cashout(table, d):
    r = table.open
    if not r or r["id"] != d.get("round"):
        raise Refused("That board is finished.")
    if not r["gems"]:
        raise Refused("Uncover a gem first.")
    return _end(table, None)


GAME = Game(
    id="mines", name="Gem Mines", family="digs", world="cave",
    tagline="Dig for gems by lamplight. Every one raises the stakes.",
    colors=("#24e5b0", "#c0ffe9", "#067552", "#00261a", "#ffb24a"),
    actions={"start": start, "reveal": reveal, "cashout": cashout},
    rules=lambda table: {"tiles": TILES, "return": RETURN, "ladders": {b: ladder(b) for b in range(1, MAX_BOMBS + 1)}},
    resume=view,
    trophies=(
        Trophy("prospector", "Prospector", "Bank a round of Gem Mines", "gem", 50,
               lambda r: r.game == "mines" and r.payout > 0),
        Trophy("steady", "Steady Hands", "Bank a round of Gem Mines with 10 gems", "gem", 250,
               lambda r: r.game == "mines" and r.payout > 0 and r.facts.get("gems", 0) >= 10),
        Trophy("sweep", "Clean Sweep", "Uncover every gem in Gem Mines", "diamond", 1000, lambda r: r.has("sweep")),
    ),
    quests=(
        Quest("gems", "Uncover 15 gems in Gem Mines", "gem", "gems", 15, 0),
        Quest("mines5", "Bank a round of Gem Mines with 5 gems", "gem", "mines_5", 1, 1),
    ),
)
