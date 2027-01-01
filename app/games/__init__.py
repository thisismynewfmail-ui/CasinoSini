"""The floor. Order here is the order on the street."""
from importlib import import_module

from .core import RNG, Game, Refused, chips  # noqa: F401

FAMILIES = {
    "reels": "Reels", "flights": "Flights", "digs": "Digs", "drops": "Drops", "wheels": "Wheels",
}
_MODULES = (
    "geniesgold", "heist", "dragon",
    "crash", "abyss", "getaway",
    "mines", "temple", "cove",
    "plinko", "nova", "luckycat",
    "wheel", "orrery", "carnival",
)

GAMES = {}
for _name in _MODULES:
    try:
        _module = import_module(f"{__name__}.{_name}")
    except ModuleNotFoundError as err:
        if err.name != f"{__name__}.{_name}":
            raise
        continue
    GAMES[_module.GAME.id] = _module.GAME
