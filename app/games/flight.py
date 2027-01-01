"""Games where a multiplier climbs until it ends, and you leave before it does.

The end point is drawn at launch. The chance of reaching a multiplier m is
``edge / m``, so leaving at any moment returns the same share of the bet on average.
The point is never sent to the browser while it still matters: the page asks the
server to ``wait``, and the answer comes back at the instant the flight ends.
"""
import math
import secrets
import threading
import time
from typing import Any, Dict, List, Optional, Tuple

from .core import RNG, Refused

GRACE = 0.5          # how far behind the clock a cash-out may arrive and still pay what was on screen


class Flight:
    """``ramps`` may return [[seconds, boost], ...] for a round: at each, the multiplier
    jumps by ``boost`` and the flight survives with chance 1/boost, which falls out of the
    same draw. ``halves`` lets a player bank half once and ride the rest."""

    def __init__(self, rate: float = 0.15, cap: float = 1000.0, edge: float = 0.97,
                 halves: bool = False) -> None:
        self.rate, self.cap, self.edge, self.halves = rate, cap, edge, halves
        self.signals: Dict[str, threading.Event] = {}

    # ---- The curve ----

    def draw(self, rng=RNG) -> float:
        raw = self.edge / (1.0 - rng.random())
        return max(1.0, min(self.cap, math.floor(raw * 100) / 100))

    def ramps(self, rng=RNG) -> List[List[float]]:
        return []

    def raw(self, seconds: float, ramps: List[List[float]] = ()) -> float:
        m = math.exp(self.rate * max(0.0, seconds))
        for at, boost in ramps:
            if seconds >= at:
                m *= boost
        return m

    def multiplier(self, seconds: float, ramps: List[List[float]] = ()) -> float:
        return max(1.0, min(self.cap, math.floor(self.raw(seconds, ramps) * 100 + 1e-7) / 100))

    def reach(self, target: float, ramps: List[List[float]] = ()) -> Tuple[float, float, float]:
        """When a climb gets to ``target``: (seconds, multiplier just before, multiplier there)."""
        return self._reach(target, ramps)[:3]

    def _reach(self, target: float, ramps: List[List[float]]) -> Tuple[float, float, float, Optional[int]]:
        boosts = 1.0
        for i, (at, boost) in enumerate(ramps):
            before = math.exp(self.rate * at) * boosts
            if target <= before:
                break
            if target <= before * boost:
                return at, before, before * boost, i
            boosts *= boost
        return max(0.0, math.log(target / boosts) / self.rate), target, target, None

    def seconds(self, target: float, ramps: List[List[float]] = ()) -> float:
        return self.reach(target, ramps)[0]

    def cleared(self, pay: float, ramps: List[List[float]]) -> int:
        """How many ramps are behind a multiplier of ``pay``."""
        return sum(pay >= self.multiplier(at, ramps) for at, _ in ramps)

    def finish(self, f: Dict[str, Any]) -> Dict[str, Any]:
        """How a flight ends if nobody touches it: when, where, on which ramp if it was one,
        and whether auto got out first."""
        at, before, there, ramp = self._reach(f["point"], f["ramps"])
        if there <= f["point"]:
            before, ramp = f["point"], None
        crash = {"result": "crash", "at": at, "end": before, "ramp": ramp}
        if f.get("auto"):
            at, _, there = self.reach(f["auto"], f["ramps"])
            if there <= f["point"] + 1e-9:
                return {**crash, "result": "auto", "at": at, "pay": math.floor(there * 100 + 1e-7) / 100}
        return crash

    # ---- Actions ----

    def start(self, table: Any, d: Dict[str, Any]) -> Dict[str, Any]:
        auto = None
        if d.get("auto"):
            try:
                auto = round(float(d["auto"]), 2)
            except (TypeError, ValueError):
                raise Refused("Auto cash-out needs a number like 2.00.") from None
            if not 1.01 <= auto <= self.cap:
                raise Refused(f"Auto cash-out can be 1.01× to {self.cap:.0f}×.")
        if table.open:
            raise Refused("Your last one is still going.", open=self.resume(table.open))
        bet, _ = table.place(d.get("bet"))
        f = {"id": secrets.token_hex(8), "bet": bet, "auto": auto, "point": self.draw(),
             "ramps": self.ramps(), "share": 1.0, "secured": 0, "start": time.time()}
        table.open = f
        self.signals[f["id"]] = threading.Event()
        return {"round": f["id"], "bet": bet, "auto": auto, "ramps": f["ramps"]}

    def cashout(self, table: Any, d: Dict[str, Any]) -> Dict[str, Any]:
        now, f = time.time(), table.open
        if not f or f["id"] != d.get("round"):
            last = table.last
            if last and last.get("round") == d.get("round"):
                return last
            raise Refused("There's nothing in the air to cash out of.")
        due = self.settle_due(table, now)
        if due:
            return due
        climbed = now - f["start"]
        pay = self.multiplier(climbed, f["ramps"])
        # Pay the number that was on screen at the click, if the trip here explains the gap.
        try:
            shown = math.floor(float(d.get("shown") or 0) * 100 + 1e-7) / 100
        except (TypeError, ValueError, OverflowError):
            shown = 0.0
        if self.multiplier(climbed - GRACE, f["ramps"]) <= shown < pay:
            pay = max(1.0, shown)
        if d.get("half"):
            if not self.halves or f["share"] < 1:
                raise Refused("Half is already banked.")
            f.update(share=0.5, secured=table.pay(f["bet"] * 0.5, pay), half_pay=pay)
            return {"round": f["id"], "result": "half", "pay": pay, "secured": f["secured"]}
        return self.land(table, "cashed", pay)

    def land(self, table: Any, result: str, pay: float) -> Dict[str, Any]:
        f = table.open
        last = self.finish(f)
        end = last["end"]
        payout = f["secured"] + (table.pay(f["bet"] * f["share"], pay) if pay else 0)
        facts = {f"{table.game.id}_2x": int(pay >= 2), f"{table.game.id}_5x": int(pay >= 5),
                 "out": int(pay), "halved": int(f["share"] < 1), "jumps": self.cleared(pay, f["ramps"])}
        events = table.finish(f["bet"], payout, pay if pay else payout / f["bet"], facts)
        table.open = None
        history = table.rec.setdefault("flights", {})
        history[table.game.id] = (history.get(table.game.id) or [])[-19:] + [round(end, 2)]
        out = {"round": f["id"], "result": result, "pay": pay, "payout": payout, "secured": f["secured"],
               "bet": f["bet"], "point": math.floor(end * 100 + 1e-7) / 100, "ramp": last["ramp"], "events": events}
        table.last = out
        signal = self.signals.pop(f["id"], None)
        if signal:
            signal.set()
        return out

    def settle_due(self, table: Any, now: Optional[float] = None) -> Optional[Dict[str, Any]]:
        """Settle a flight whose end has passed, whether or not anyone was watching."""
        f = table.open
        if not f:
            return None
        how = self.finish(f)
        if (now or time.time()) < f["start"] + how["at"]:
            return None
        return self.land(table, how["result"], how.get("pay", 0))

    def resume(self, f: Dict[str, Any]) -> Dict[str, Any]:
        return {"round": f["id"], "bet": f["bet"], "auto": f["auto"], "ramps": f["ramps"],
                "secured": f["secured"], "half_pay": f.get("half_pay"), "elapsed": max(0.0, time.time() - f["start"])}
