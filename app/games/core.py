"""What every game on the floor is built from.

A game is one module in this package with a ``GAME`` in it: its rules, its odds and
the actions a player can take. Outcomes are drawn here on the server, and paid,
before the browser animates them.

A "pay" is always a multiple of the bet, so 2.5 means a 10-chip bet returns 25.
"""
import math
import random
from dataclasses import dataclass, field
from typing import Any, Callable, Dict, Sequence, Tuple

RNG = random.SystemRandom()


class Refused(Exception):
    """A request the house turns down. Nothing it touched is saved."""

    def __init__(self, message: str, status: int = 400, **extra: Any) -> None:
        super().__init__(message)
        self.message, self.status, self.extra = message, status, extra


def chips(bet: float, pay: float) -> int:
    """Whole chips in a multiple of a bet. ``Table.pay`` looks after the fraction."""
    return int(math.floor(bet * pay + 1e-9))


def as_int(value: Any, message: str) -> int:
    if isinstance(value, bool):
        raise Refused(message)
    try:
        return int(value)
    except (TypeError, ValueError, OverflowError):
        raise Refused(message) from None


def expected(pays: Sequence[float], odds: Sequence[float] = ()) -> float:
    """Average return of a pay table. Without odds, every entry is equally likely."""
    if not odds:
        return sum(pays) / len(pays)
    return sum(p * q for p, q in zip(pays, odds))


@dataclass
class Round:
    """A settled round, as trophies see it."""
    game: str
    bet: int
    payout: int
    pay: float
    rec: Dict[str, Any]
    stats: Dict[str, Any]
    facts: Dict[str, int] = field(default_factory=dict)

    @property
    def won(self) -> bool:
        return self.payout > self.bet

    def plays(self, game: str) -> int:
        return int((self.rec.get("stats_by_game") or {}).get(game, {}).get("plays") or 0)

    def has(self, fact: str) -> bool:
        return self.facts.get(fact, 0) > 0


@dataclass(frozen=True)
class Trophy:
    id: str
    name: str
    how: str
    icon: str
    reward: int
    test: Callable[[Round], bool]


@dataclass(frozen=True)
class Quest:
    """``row`` is how demanding it is, 0 to 2. Each day draws one from every row.
    ``counter`` is a fact the game reports when a round settles."""
    id: str
    label: str
    icon: str
    counter: str
    target: int
    row: int


@dataclass(frozen=True)
class Game:
    id: str
    name: str
    family: str                                   # reels, flights, digs, drops, wheels
    world: str                                    # static/js/worlds/<world>.js
    tagline: str
    colors: Tuple[str, str, str, str, str]        # accent, light, dark, ink on accent, second accent
    actions: Dict[str, Callable[[Any, Dict[str, Any]], Dict[str, Any]]]
    rules: Callable[[Any], Dict[str, Any]] = lambda table: {}
    resume: Callable[[Dict[str, Any]], Any] = lambda round_: None
    page: Callable[[Dict[str, Any]], Dict[str, Any]] = lambda rec: {}
    flight: Any = None
    trophies: Tuple[Trophy, ...] = ()
    quests: Tuple[Quest, ...] = ()

    @property
    def style(self) -> str:
        names = ("--accent", "--accent-hi", "--accent-lo", "--accent-ink", "--accent2")
        return ";".join(f"{n}:{c}" for n, c in zip(names, self.colors))

    def card(self) -> Dict[str, Any]:
        """What the lobby needs to put this game on the street."""
        return {"id": self.id, "name": self.name, "family": self.family, "world": self.world,
                "tagline": self.tagline, "style": self.style, "colors": list(self.colors)}
