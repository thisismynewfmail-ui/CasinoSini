"""One player's seat at one game, for the length of a request.

Games use this to take bets, keep an unfinished round, and settle. Everything lands
on the player's record, which the server saves once when the action returns.
"""
import math
import time
from typing import Any, Dict, Optional, Tuple

from . import economy, store
from .games.core import Game, Refused, as_int

FEED_WORTHY_PAY = 5        # a win this many times the bet makes the big-win feed
FEED_WORTHY_CHIPS = 500


class Table:
    def __init__(self, rec: Dict[str, Any], casino: Dict[str, Any], game: Game) -> None:
        self.rec, self.casino, self.game = rec, casino, game

    # ---- The round in progress, if this game has one ----

    @property
    def open(self) -> Optional[Dict[str, Any]]:
        return (self.rec.get("open") or {}).get(self.game.id)

    @open.setter
    def open(self, value: Optional[Dict[str, Any]]) -> None:
        rounds = self.rec.setdefault("open", {})
        if value is None:
            rounds.pop(self.game.id, None)
        else:
            rounds[self.game.id] = value

    @property
    def last(self) -> Optional[Dict[str, Any]]:
        """The result of the last finished round, for a reply that got lost on the way."""
        return (self.rec.get("last_round") or {}).get(self.game.id)

    @last.setter
    def last(self, value: Dict[str, Any]) -> None:
        self.rec.setdefault("last_round", {})[self.game.id] = value

    # ---- Money ----

    def place(self, amount: Any, cost: float = 1.0) -> Tuple[int, int]:
        """Check a bet and take it. Returns the bet and what it cost in chips."""
        bet = as_int(amount, "Enter a bet in whole chips.")
        minimum = int(self.casino["min_bet"])
        if bet < minimum:
            raise Refused(f"The minimum bet is {minimum} chips.")
        stake = math.ceil(bet * cost - 1e-9)
        if stake > int(self.rec.get("tokens") or 0):
            raise Refused("Not enough chips for that bet.", short=True)
        self.rec["tokens"] = int(self.rec.get("tokens") or 0) - stake
        return bet, stake

    def pay(self, bet: float, times: float) -> int:
        """Chips for a multiple of a bet. A fraction of a chip stays on the player's record
        and is paid once it makes a whole one, so small bets return exactly what big ones do."""
        owed = bet * times + float(self.rec.get("crumbs") or 0)
        whole = math.floor(owed + 1e-9)
        self.rec["crumbs"] = round(max(0.0, owed - whole), 6)
        return whole

    def finish(self, bet: int, payout: int, pay: float, facts: Optional[Dict[str, int]] = None,
               kind: str = "win", bonus_round: bool = False) -> Dict[str, Any]:
        """Pay a finished round and report what it unlocked."""
        events = economy.settle(self.rec, self.game.id, bet, payout, pay, self.casino, facts, bonus_round)
        if kind == "jackpot" or (payout > bet and (pay >= FEED_WORTHY_PAY or payout >= FEED_WORTHY_CHIPS)):
            store.floor.add_win({
                "name": self.rec.get("name") or self.rec["username"], "username": self.rec["username"],
                "avatar_ts": self.rec.get("avatar_ts") or 0, "game": self.game.id,
                "payout": payout, "pay": round(pay, 2), "kind": kind, "ts": int(time.time()),
            }, self.seeds)
        return events

    # ---- Genie's Gold jackpots ----

    @property
    def jackpots(self) -> Dict[str, Dict[str, Any]]:
        return self.casino["geniesgold"]["jackpots"]

    @property
    def seeds(self) -> Dict[str, float]:
        return {tier: rule["seed"] for tier, rule in self.jackpots.items()}

    @property
    def feed_pct(self) -> float:
        return float(self.casino["geniesgold"]["jackpot_feed_pct"])

    def pools(self) -> Dict[str, float]:
        return store.floor.pools(self.seeds)

    def feed_jackpots(self, stake: int) -> Dict[str, float]:
        return store.floor.feed(stake * self.feed_pct / 100, self.seeds)

    def take_jackpot(self, tier: str) -> int:
        return store.floor.take(tier, self.seeds)
