"""Temple Climb: nine floors, one door on each, and how high you dare."""
import math
import secrets
from typing import Any, Dict, List, Optional

from .core import RNG, Game, Quest, Refused, Trophy, as_int, chips

FLOORS = 9
RETURN = 0.97
# doors on a floor, and how many of them are trapped
LEVELS = {"easy": (4, 1), "medium": (3, 1), "hard": (2, 1), "expert": (3, 2), "master": (4, 3)}


def chance(level: str, floors: int) -> float:
    """Chance of picking a safe door on ``floors`` floors in a row."""
    doors, traps = LEVELS[level]
    return ((doors - traps) / doors) ** floors


def multiplier(level: str, floors: int) -> float:
    if floors <= 0:
        return 1.0
    return math.floor(RETURN / chance(level, floors) * 100 + 1e-9) / 100


def ladder(level: str) -> List[float]:
    return [multiplier(level, n) for n in range(1, FLOORS + 1)]


def build(level: str, rng=RNG) -> List[List[int]]:
    """Which doors are trapped on every floor, set before the first step."""
    doors, traps = LEVELS[level]
    return [sorted(rng.sample(range(doors), traps)) for _ in range(FLOORS)]


def view(r: Dict[str, Any]) -> Dict[str, Any]:
    """The climb as the player may see it: never where the traps are."""
    level, floor = r["level"], len(r["path"])
    return {
        "round": r["id"], "bet": r["bet"], "level": level, "path": r["path"], "floor": floor,
        "pay": multiplier(level, floor),
        "payout": chips(r["bet"], multiplier(level, floor)) if floor else 0,
        "next_pay": multiplier(level, floor + 1) if floor < FLOORS else None,
        "safe": round(chance(level, 1), 4),
    }


def start(table, d):
    level = str(d.get("level") or "medium")
    if level not in LEVELS:
        raise Refused("Unknown difficulty.")
    if table.open:
        raise Refused("You're already on the temple.", open=view(table.open))
    bet, _ = table.place(d.get("bet"))
    table.open = {"id": secrets.token_hex(8), "bet": bet, "level": level, "traps": build(level), "path": []}
    return view(table.open)


def _end(table, hit: Optional[int]) -> Dict[str, Any]:
    r, table.open = table.open, None
    level, floors = r["level"], len(r["path"])
    pay = 0 if hit is not None else multiplier(level, floors)
    payout = table.pay(r["bet"], pay) if pay else 0
    summit = hit is None and floors == FLOORS
    facts = {"floors": floors, "temple_bank": int(hit is None), "temple_6": int(hit is None and floors >= 6),
             "summit": int(summit), "summit_hard": int(summit and chance(level, 1) <= 0.5)}
    return {"over": True, "hit": hit, "traps": r["traps"], "path": r["path"], "level": level, "floor": floors,
            "pay": pay, "payout": payout, "bet": r["bet"], "summit": summit,
            "events": table.finish(r["bet"], payout, pay, facts)}


def step(table, d):
    r = table.open
    if not r or r["id"] != d.get("round"):
        raise Refused("That climb is over.")
    door = as_int(d.get("door"), "Pick a door.")
    if not 0 <= door < LEVELS[r["level"]][0]:
        raise Refused("Pick one of the doors.")
    if door in r["traps"][len(r["path"])]:
        return _end(table, door)
    r["path"].append(door)
    if len(r["path"]) == FLOORS:
        return {**_end(table, None), "door": door}
    return {"over": False, "door": door, **view(r)}


def cashout(table, d):
    r = table.open
    if not r or r["id"] != d.get("round"):
        raise Refused("That climb is over.")
    if not r["path"]:
        raise Refused("Climb a floor first.")
    return _end(table, None)


def rules(table):
    return {"floors": FLOORS, "return": RETURN,
            "levels": {k: {"doors": n, "traps": t, "ladder": ladder(k)} for k, (n, t) in LEVELS.items()}}


GAME = Game(
    id="temple", name="Temple Climb", family="digs", world="jungle",
    tagline="Nine floors of old stone. One door on each is enough to end it.",
    colors=("#b6e03a", "#f0ffc0", "#55720a", "#141c00", "#ffb84a"),
    actions={"start": start, "step": step, "cashout": cashout}, rules=rules, resume=view,
    trophies=(
        Trophy("temple_bank", "First Footing", "Bank a round of Temple Climb", "torch", 50, lambda r: r.has("temple_bank")),
        Trophy("temple_summit", "Above the Clouds", "Reach the summit of the temple", "idol", 300, lambda r: r.has("summit")),
        Trophy("temple_hard", "The Golden Idol", "Reach the summit on Hard, Expert or Master", "temple", 1000,
               lambda r: r.has("summit_hard")),
    ),
    quests=(
        Quest("floors", "Climb 12 floors in Temple Climb", "temple", "floors", 12, 0),
        Quest("temple6", "Bank a Temple Climb from floor 6 or higher", "torch", "temple_6", 1, 2),
    ),
)
