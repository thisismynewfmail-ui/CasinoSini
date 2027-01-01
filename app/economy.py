"""What a settled round adds up to: stats, rank, lamp, quests and trophies.

These functions edit a player record in place and return what changed, so a round
and everything it unlocks are saved together in one write.
"""
import datetime
import hashlib
import random
import time
from dataclasses import dataclass, field
from typing import Any, Callable, Dict, List, Optional

from .games import GAMES
from .store import EMPTY_STATS


def today(offset_days: int = 0) -> str:
    return (datetime.date.today() + datetime.timedelta(days=offset_days)).isoformat()


def stats_of(rec: Dict[str, Any]) -> Dict[str, Any]:
    stats = rec.setdefault("stats", {})
    for key, value in EMPTY_STATS.items():
        if not isinstance(stats.get(key), (int, float)):
            stats[key] = value
    return stats


# ---------------------------------------------------------------------------
# Rank
# ---------------------------------------------------------------------------

TITLES = [
    "Walk-in", "Regular", "Night Owl", "High Roller", "Headliner", "House Favourite",
    "Legend", "Neon Royalty", "Myth", "Immortal", "Apex",
]
MAX_LEVEL = 99


def level_state(stats: Dict[str, Any]) -> Dict[str, Any]:
    xp = int(stats.get("games_played") or 0) * 10 + int(stats.get("total_wagered") or 0) // 5
    level, need, into = 1, 500, xp
    while into >= need and level < MAX_LEVEL:
        into -= need
        level += 1
        need = int(need * 1.35)
    return {
        "level": level,
        "title": TITLES[min(level // 5, len(TITLES) - 1)],
        "xp": xp,
        "into": into,
        "need": need,
        "progress": round(min(1.0, into / need), 4),
        "next_reward": level_reward(level + 1),
    }


def level_reward(level: int) -> int:
    return 50 * level


# ---------------------------------------------------------------------------
# The lamp: Genie's Gold loyalty, filled by chips wagered in any game
# ---------------------------------------------------------------------------

LAMPS = ["Copper", "Bronze", "Silver", "Gold", "Emerald", "Sapphire", "Ruby", "Diamond", "Djinn"]


def _lamp_rules(casino: Dict[str, Any]) -> Dict[str, int]:
    return {"size": max(1, int(casino.get("loyalty_tier_size", 2000))),
            "reward": max(0, int(casino.get("loyalty_reward", 200)))}


def lamp_state(rec: Dict[str, Any], casino: Dict[str, Any]) -> Dict[str, Any]:
    rule = _lamp_rules(casino)

    def size(n: int) -> int:
        return min(rule["size"] * 5, rule["size"] + rule["size"] // 4 * n)

    def reward(n: int) -> int:
        return rule["reward"] + rule["reward"] // 10 * n

    left = int(stats_of(rec)["total_wagered"])
    filled = 0
    while left >= size(filled):
        left -= size(filled)
        filled += 1
    claimed = min(int(rec.get("loyalty_claimed_tier") or 0), filled)
    return {
        "name": LAMPS[min(filled, len(LAMPS) - 1)],
        "filled": filled,
        "claimed": claimed,
        "ready": filled - claimed,
        "reward": sum(reward(n) for n in range(claimed, filled)),
        "next_reward": reward(filled),
        "size": size(filled),
        "to_next": size(filled) - left,
        "progress": round(left / size(filled), 4),
    }


# ---------------------------------------------------------------------------
# Daily bonus
# ---------------------------------------------------------------------------

BONUS_DAYS = 7


def bonus_state(rec: Dict[str, Any], casino: Dict[str, Any]) -> Dict[str, Any]:
    base = int(casino.get("daily_bonus", 250))
    last = rec.get("last_bonus") or ""
    streak = int(rec.get("bonus_streak") or 0)
    available = last != today()
    if available:
        streak = streak if last == today(-1) else 0
    track = [base + 25 * n for n in range(BONUS_DAYS)]
    day = min(streak, BONUS_DAYS - 1)
    return {"available": available, "streak": streak, "track": track, "amount": track[day]}


def claim_bonus(rec: Dict[str, Any], casino: Dict[str, Any]) -> Optional[int]:
    state = bonus_state(rec, casino)
    if not state["available"]:
        return None
    rec["last_bonus"] = today()
    rec["bonus_streak"] = state["streak"] + 1
    rec["tokens"] += state["amount"]
    return state["amount"]


# ---------------------------------------------------------------------------
# Quests, and the house match on top of them
# ---------------------------------------------------------------------------
# One quest is drawn from each row every day, the same three all day long.
# (id, label, icon, counter, target, reward, game to open)

QUEST_ROWS = [
    [
        ("tour", "Play 3 different games", "compass", "games", 3, 120, None),
        ("rounds", "Play 15 rounds", "dice", "rounds", 15, 120, None),
        ("drops", "Drop 15 crystals", "crystal", "drops", 15, 120, "plinko"),
        ("reels", "Spin Genie's Gold 20 times", "lamp", "reels", 20, 120, "geniesgold"),
        ("gems", "Uncover 15 gems", "gem", "gems", 15, 120, "mines"),
    ],
    [
        ("wins", "Win 6 rounds", "trophy", "wins", 6, 180, None),
        ("crash2", "Cash out at 2× or higher, 3 times", "rocket", "crash_2x", 3, 180, "crash"),
        ("mines5", "Bank a round with 5 gems", "gem", "mines_5", 1, 180, "mines"),
        ("blessing", "Get 2 Genie's Blessings", "lamp", "blessings", 2, 180, "geniesgold"),
        ("wheel2", "Land 2× or better on the wheel, twice", "wheel", "wheel_2x", 2, 180, "wheel"),
    ],
    [
        ("streak3", "Win 3 in a row", "flame", "streak_3", 1, 250, None),
        ("ten", "Land a 10× win in any game", "star", "pay_10", 1, 250, None),
        ("crash5", "Cash out at 5× or higher", "rocket", "crash_5x", 1, 250, "crash"),
        ("plinko5", "Land two crystals on 5× or better", "crystal", "plinko_5x", 2, 250, "plinko"),
    ],
]


def _day(rec: Dict[str, Any]) -> Dict[str, Any]:
    day = rec.get("daily")
    if not isinstance(day, dict) or day.get("date") != today():
        day = {"date": today(), "counts": {}, "games": [], "claimed": [], "matched": False}
        rec["daily"] = day
    return day


def _todays_quests(rec: Dict[str, Any], date: str) -> List[tuple]:
    seed = hashlib.sha256(f"{date}:{rec['username']}".encode()).hexdigest()
    pick = random.Random(seed)
    return [pick.choice(row) for row in QUEST_ROWS]


def quest_state(rec: Dict[str, Any]) -> Dict[str, Any]:
    day = _day(rec)
    quests = []
    for qid, label, icon, counter, target, reward, game in _todays_quests(rec, day["date"]):
        done = min(target, int(day["counts"].get(counter, 0)))
        quests.append({"id": qid, "label": label, "icon": icon, "target": target, "done": done,
                       "reward": reward, "game": game, "complete": done >= target,
                       "claimed": qid in day["claimed"]})
    earned = sum(q["reward"] for q in quests if q["claimed"])
    return {
        "quests": quests,
        "ready": sum(q["complete"] and not q["claimed"] for q in quests),
        "match": {
            "earned": earned,
            "total": sum(q["reward"] for q in quests),
            "ready": all(q["claimed"] for q in quests) and not day["matched"],
            "claimed": bool(day["matched"]),
        },
    }


def claim_quest(rec: Dict[str, Any], quest_id: str) -> Optional[int]:
    quest = next((q for q in quest_state(rec)["quests"] if q["id"] == quest_id), None)
    if not quest or not quest["complete"] or quest["claimed"]:
        return None
    _day(rec)["claimed"].append(quest_id)
    rec["tokens"] += quest["reward"]
    return quest["reward"]


def claim_match(rec: Dict[str, Any]) -> Optional[int]:
    match = quest_state(rec)["match"]
    if not match["ready"]:
        return None
    _day(rec)["matched"] = True
    rec["tokens"] += match["total"]
    return match["total"]


# ---------------------------------------------------------------------------
# Trophies
# ---------------------------------------------------------------------------

@dataclass
class Round:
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


@dataclass(frozen=True)
class Trophy:
    id: str
    name: str
    how: str
    icon: str
    reward: int
    test: Callable[[Round], bool]


TROPHIES = [
    Trophy("lamp", "Rub the Lamp", "Spin Genie's Gold", "lamp", 50, lambda r: r.game == "geniesgold"),
    Trophy("blessed", "Blessed", "Receive a Genie's Blessing", "sparkle", 100,
           lambda r: r.facts.get("blessings", 0) > 0),
    Trophy("wishes", "Three Wishes", "Set off free spins on Genie's Gold", "star", 200,
           lambda r: r.facts.get("wish", 0) > 0),
    Trophy("jackpot", "Jackpot", "Win any progressive jackpot", "crown", 500,
           lambda r: r.facts.get("jackpot", 0) > 0),
    Trophy("liftoff", "Liftoff", "Cash out of Aether Crash", "rocket", 50,
           lambda r: r.game == "crash" and r.payout > 0),
    Trophy("strato", "Stratosphere", "Cash out at 5× or higher", "rocket", 150,
           lambda r: r.game == "crash" and r.pay >= 5),
    Trophy("moonshot", "Moonshot", "Cash out at 10× or higher", "moon", 300,
           lambda r: r.game == "crash" and r.pay >= 10),
    Trophy("deepspace", "Deep Space", "Cash out at 25× or higher", "planet", 750,
           lambda r: r.game == "crash" and r.pay >= 25),
    Trophy("prospector", "Prospector", "Bank a round of Gem Mines", "gem", 50,
           lambda r: r.game == "mines" and r.payout > 0),
    Trophy("steady", "Steady Hands", "Bank a round with 10 gems", "gem", 250,
           lambda r: r.game == "mines" and r.payout > 0 and r.facts.get("gems", 0) >= 10),
    Trophy("sweep", "Clean Sweep", "Uncover every gem on the board", "diamond", 1000,
           lambda r: r.facts.get("sweep", 0) > 0),
    Trophy("drop", "First Drop", "Drop a crystal", "crystal", 50, lambda r: r.game == "plinko"),
    Trophy("hail", "Hailstorm", "Drop 100 crystals", "crystal", 250, lambda r: r.plays("plinko") >= 100),
    Trophy("edge", "Edge Case", "Land a crystal in an outside slot", "target", 750,
           lambda r: r.facts.get("edge", 0) > 0),
    Trophy("stage", "Centre Stage", "Hit a wheel's top prize", "wheel", 200,
           lambda r: r.facts.get("wheel_top", 0) > 0),
    Trophy("tour", "Grand Tour", "Play all five games", "compass", 200,
           lambda r: all(r.plays(g) for g in GAMES)),
    Trophy("roll", "On a Roll", "Win 5 in a row", "flame", 250, lambda r: r.stats["streak"] >= 5),
    Trophy("inferno", "Inferno", "Win 8 in a row", "flame", 1000, lambda r: r.stats["streak"] >= 8),
    Trophy("fifty", "Lightning Strike", "Land a 50× win in any game", "bolt", 500, lambda r: r.pay >= 50),
    Trophy("ten", "Made It", "Reach rank 10", "crown", 500,
           lambda r: level_state(r.stats)["level"] >= 10),
]


def trophy_state(rec: Dict[str, Any]) -> List[Dict[str, Any]]:
    won = rec.get("trophies") or {}
    return [{"id": t.id, "name": t.name, "how": t.how, "icon": t.icon, "reward": t.reward,
             "won": won.get(t.id)} for t in TROPHIES]


# ---------------------------------------------------------------------------
# Settling
# ---------------------------------------------------------------------------

def take_bet(rec: Dict[str, Any], amount: int) -> None:
    rec["tokens"] = int(rec.get("tokens") or 0) - amount


def settle(rec: Dict[str, Any], game: str, bet: int, payout: int, pay: float,
           casino: Dict[str, Any], facts: Optional[Dict[str, int]] = None,
           bonus_round: bool = False) -> Dict[str, Any]:
    """Pay a finished round and work out everything it unlocked.

    ``bet`` is what the round cost. A return above it is a win, equal is a push,
    anything less is a loss. ``bonus_round`` marks free spins: they pay, but the
    spin that set them off was already counted. That spin isn't a loss either.
    """
    facts = dict(facts or {})
    lost = payout < bet and not bonus_round and not facts.get("wish")
    stats = stats_of(rec)
    # Ranks reached before rank rewards existed are already in the past.
    rec.setdefault("level_paid", level_state(stats)["level"])
    lamps_before = lamp_state(rec, casino)["filled"]
    done_before = {q["id"] for q in quest_state(rec)["quests"] if q["complete"]}

    rec["tokens"] = int(rec.get("tokens") or 0) + payout
    stats["total_won"] += payout
    if not bonus_round:
        stats["total_wagered"] += bet
        stats["games_played"] += 1
    if payout > bet:
        stats["wins"] += 1
        stats["streak"] += 1
    elif lost:
        stats["losses"] += 1
        stats["streak"] = 0
    stats["best_streak"] = max(int(stats.get("best_streak") or 0), stats["streak"])
    stats["biggest_win"] = max(int(stats.get("biggest_win") or 0), payout - bet)

    mine = rec.setdefault("stats_by_game", {}).setdefault(game, {})
    for key, add in (("plays", not bonus_round), ("wins", payout > bet),
                     ("losses", lost),
                     ("wagered", 0 if bonus_round else bet), ("won", payout)):
        mine[key] = int(mine.get(key) or 0) + int(add)
    mine["best"] = max(int(mine.get("best") or 0), payout)
    mine["best_pay"] = max(float(mine.get("best_pay") or 0), pay if payout else 0)

    day = _day(rec)
    if not bonus_round:
        facts["rounds"] = 1
    if payout > bet:
        facts["wins"] = 1
        if stats["streak"] >= 3:
            facts["streak_3"] = 1
    if pay >= 10:
        facts["pay_10"] = 1
    for key, n in facts.items():
        day["counts"][key] = int(day["counts"].get(key, 0)) + int(n)
    if game not in day["games"]:
        day["games"].append(game)
    day["counts"]["games"] = len(day["games"])

    events: Dict[str, Any] = {"level_up": None, "trophies": [], "quests": [], "lamp": False}

    this = Round(game, bet, payout, pay, rec, stats, facts)
    cabinet = rec.setdefault("trophies", {})
    for t in TROPHIES:
        if t.id not in cabinet and t.test(this):
            cabinet[t.id] = int(time.time())
            rec["tokens"] += t.reward
            events["trophies"].append({"id": t.id, "name": t.name, "how": t.how,
                                       "icon": t.icon, "reward": t.reward})

    now = level_state(stats)
    if now["level"] > rec["level_paid"]:
        reward = sum(level_reward(n) for n in range(rec["level_paid"] + 1, now["level"] + 1))
        rec["level_paid"] = now["level"]
        rec["tokens"] += reward
        events["level_up"] = {"level": now["level"], "title": now["title"], "reward": reward}

    events["quests"] = [q["label"] for q in quest_state(rec)["quests"]
                        if q["complete"] and q["id"] not in done_before]
    events["lamp"] = lamp_state(rec, casino)["filled"] > lamps_before
    return events
