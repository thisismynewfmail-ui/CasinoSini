"""Pirate's Cove: thirty spots of sand, and every find multiplies the haul."""
import secrets
from typing import Any, Dict, List, Optional

from .core import RNG, Game, Quest, Refused, Trophy, as_int, chips

SPOTS = 30
EDGE = 97                 # the house keeps 3%, taken once as the bet goes ashore
FULL = 5000               # a haul this big comes aboard by itself, and pays in full
SKULL = -1

# What a find is worth, in hundredths: a 150 multiplies the haul by 1.5
TREASURES = (
    ("coin", "Doubloon", 105), ("pearl", "Pearl", 110), ("goblet", "Silver goblet", 125), ("ruby", "Ruby", 150),
    ("crown", "Crown", 200), ("dagger", "Jewelled dagger", 300), ("idol", "Golden idol", 500), ("eye", "Kraken's Eye", 1000),
)
VALUES = [value for _, _, value in TREASURES]

# How many spots in a thousand hold each treasure. The rest are skulls. Every row
# is balanced so that a dig leaves the haul worth the same on average.
TIDES = {
    "calm": (586, 202, 70, 30, 8, 3, 1, 0),
    "rough": (282, 224, 150, 90, 40, 10, 3, 1),
    "storm": (0, 235, 142, 150, 92, 30, 9, 2),
}


def safe(tide: str) -> float:
    return sum(TIDES[tide]) / 1000


def bury(tide: str, rng=RNG) -> List[int]:
    """What lies under each spot, each drawn on its own before the first dig."""
    kinds = list(range(len(TREASURES))) + [SKULL]
    weights = list(TIDES[tide]) + [1000 - sum(TIDES[tide])]
    return rng.choices(kinds, weights, k=SPOTS)


def worth(finds: List[int]) -> float:
    """The haul as a multiple of the bet, rounded down to a hundredth only at the end."""
    product, scale = EDGE, 1
    for kind in finds:
        product, scale = product * VALUES[kind], scale * 100
    return (product // scale) / 100


def view(r: Dict[str, Any]) -> Dict[str, Any]:
    """The round as the player may see it: never what is still in the sand."""
    finds = [r["sand"][spot] for spot in r["dug"]]
    pay = worth(finds)
    return {"round": r["id"], "bet": r["bet"], "tide": r["tide"], "dug": r["dug"], "finds": finds, "pay": pay,
            "payout": chips(r["bet"], pay) if finds else 0, "safe": safe(r["tide"])}


def start(table, d):
    tide = str(d.get("tide") or "calm")
    if tide not in TIDES:
        raise Refused("Unknown tide.")
    if table.open:
        raise Refused("You're already ashore.", open=view(table.open))
    bet, _ = table.place(d.get("bet"))
    table.open = {"id": secrets.token_hex(8), "bet": bet, "tide": tide, "sand": bury(tide), "dug": []}
    return view(table.open)


def _end(table, hit: Optional[int]) -> Dict[str, Any]:
    r, table.open = table.open, None
    finds = [r["sand"][spot] for spot in r["dug"]]
    pay = 0 if hit is not None else worth(finds)
    payout = table.pay(r["bet"], pay) if pay else 0
    facts = {"finds": len(finds), "cove_bank": int(hit is None), "cove_2x": int(pay >= 2), "cove_5x": int(pay >= 5),
             "cove_10x": int(pay >= 10), "cove_eye": finds.count(len(TREASURES) - 1)}
    return {"over": True, "hit": hit, "sand": r["sand"], "dug": r["dug"], "finds": finds, "tide": r["tide"],
            "pay": pay, "payout": payout, "bet": r["bet"], "lost": worth(finds) if finds else 0,
            "full": hit is None and (len(finds) == SPOTS or pay >= FULL),
            "events": table.finish(r["bet"], payout, pay, facts)}


def dig(table, d):
    r = table.open
    if not r or r["id"] != d.get("round"):
        raise Refused("That haul is finished.")
    spot = as_int(d.get("spot"), "Pick a spot.")
    if not 0 <= spot < SPOTS or spot in r["dug"]:
        raise Refused("Pick a spot you haven't dug.")
    if r["sand"][spot] == SKULL:
        return _end(table, spot)
    r["dug"].append(spot)
    v = view(r)
    found = {"spot": spot, "kind": v["finds"][-1], "before": worth(v["finds"][:-1])}
    if v["pay"] >= FULL or len(r["dug"]) == SPOTS:
        return {**_end(table, None), **found}
    return {"over": False, **v, **found}


def cashout(table, d):
    r = table.open
    if not r or r["id"] != d.get("round"):
        raise Refused("That haul is finished.")
    if not r["dug"]:
        raise Refused("Dig up something first.")
    return _end(table, None)


def rules(table):
    return {"spots": SPOTS, "return": EDGE / 100, "full": FULL,
            "treasures": [{"id": i, "name": n, "value": v / 100} for i, n, v in TREASURES],
            "tides": {k: {"safe": safe(k), "odds": [w / 1000 for w in row]} for k, row in TIDES.items()}}


GAME = Game(
    id="cove", name="Pirate's Cove", family="digs", world="lagoon",
    tagline="Every treasure multiplies the last. So does the risk of the next hole.",
    colors=("#3fe8e0", "#d2fffb", "#0b6f78", "#002a2b", "#ff7a59"),
    actions={"start": start, "dig": dig, "cashout": cashout}, rules=rules, resume=view,
    trophies=(
        Trophy("cove_bank", "First Haul", "Bring a haul aboard in Pirate's Cove", "anchor", 50, lambda r: r.has("cove_bank")),
        Trophy("cove_ransom", "King's Ransom", "Bring a haul of 10× or better aboard", "chest", 300, lambda r: r.has("cove_10x")),
        Trophy("cove_eye", "The Kraken's Eye", "Dig up the Kraken's Eye in Pirate's Cove", "eye", 1000, lambda r: r.has("cove_eye")),
    ),
    quests=(
        Quest("cove2", "Bring aboard 2× or better in Pirate's Cove, twice", "chest", "cove_2x", 2, 1),
        Quest("cove5", "Bring aboard 5× or better in Pirate's Cove", "skull", "cove_5x", 1, 2),
    ),
)
