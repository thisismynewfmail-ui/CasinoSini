"""What a settled round adds up to: stats, rank, lamp, quests and trophies.

These functions edit a player record in place and return what changed, so a round
and everything it unlocks are saved together in one write.
"""
import datetime
import hashlib
import random
import time
from typing import Any, Dict, List, Optional

from .games import GAMES
from .games.core import Quest, Round, Trophy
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
# One quest is drawn from each row every day, the same three all day long. Games add
# their own to these.

QUEST_REWARDS = (120, 180, 250)
HOUSE_QUESTS = (
    Quest("tour", "Play 3 different games", "compass", "games", 3, 0),
    Quest("rounds", "Play 15 rounds", "dice", "rounds", 15, 0),
    Quest("wins", "Win 6 rounds", "trophy", "wins", 6, 1),
    Quest("explore", "Play 5 different games", "compass", "games", 5, 1),
    Quest("streak3", "Win 3 in a row", "flame", "streak_3", 1, 2),
    Quest("ten", "Land a 10× win in any game", "star", "pay_10", 1, 2),
)


def _quest_rows() -> List[List[tuple]]:
    """(quest, game to open) for each level of difficulty."""
    rows: List[List[tuple]] = [[], [], []]
    for quest in HOUSE_QUESTS:
        rows[quest.row].append((quest, None))
    for game in GAMES.values():
        for quest in game.quests:
            rows[quest.row].append((quest, game.id))
    return rows


def _day(rec: Dict[str, Any]) -> Dict[str, Any]:
    day = rec.get("daily")
    if not isinstance(day, dict) or day.get("date") != today():
        day = {"date": today(), "counts": {}, "games": [], "claimed": [], "matched": False}
        rec["daily"] = day
    return day


def _todays_quests(rec: Dict[str, Any], day: Dict[str, Any]) -> List[tuple]:
    rows = _quest_rows()
    known = {quest.id: (quest, game) for row in rows for quest, game in row}
    if not all(qid in known for qid in day.get("quests") or [None]):
        pick = random.Random(hashlib.sha256(f"{day['date']}:{rec['username']}".encode()).hexdigest())
        day["quests"] = [pick.choice(row)[0].id for row in rows]
    return [known[qid] for qid in day["quests"]]


def quest_state(rec: Dict[str, Any]) -> Dict[str, Any]:
    day = _day(rec)
    quests = []
    for quest, game in _todays_quests(rec, day):
        done = min(quest.target, int(day["counts"].get(quest.counter, 0)))
        quests.append({"id": quest.id, "label": quest.label, "icon": quest.icon, "target": quest.target,
                       "done": done, "reward": QUEST_REWARDS[quest.row], "game": game,
                       "complete": done >= quest.target, "claimed": quest.id in day["claimed"]})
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

HOUSE_TROPHIES = (
    Trophy("tour", "Grand Tour", "Play every game on the street", "compass", 500,
           lambda r: all(r.plays(g) for g in GAMES)),
    Trophy("roll", "On a Roll", "Win 5 in a row", "flame", 250, lambda r: r.stats["streak"] >= 5),
    Trophy("inferno", "Inferno", "Win 8 in a row", "flame", 1000, lambda r: r.stats["streak"] >= 8),
    Trophy("fifty", "Lightning Strike", "Land a 50× win in any game", "bolt", 500, lambda r: r.pay >= 50),
    Trophy("ten", "Made It", "Reach rank 10", "crown", 500, lambda r: level_state(r.stats)["level"] >= 10),
)


def _trophy_owners() -> List[tuple]:
    """(trophy, game it belongs to) for everything on the wall."""
    return [(t, game.id) for game in GAMES.values() for t in game.trophies] + [(t, None) for t in HOUSE_TROPHIES]


def trophies() -> List[Trophy]:
    return [t for t, _ in _trophy_owners()]


def trophy_state(rec: Dict[str, Any]) -> List[Dict[str, Any]]:
    won = rec.get("trophies") or {}
    return [{"id": t.id, "name": t.name, "how": t.how, "icon": t.icon, "reward": t.reward,
             "game": game, "won": won.get(t.id)} for t, game in _trophy_owners()]


# ---------------------------------------------------------------------------
# Settling
# ---------------------------------------------------------------------------

def settle(rec: Dict[str, Any], game: str, bet: int, payout: int, pay: float,
           casino: Dict[str, Any], facts: Optional[Dict[str, int]] = None,
           bonus_round: bool = False) -> Dict[str, Any]:
    """Pay a finished round and work out everything it unlocked.

    ``bet`` is what the round cost. A return above it is a win, equal is a push,
    anything less is a loss. ``bonus_round`` marks free spins: they pay, but the
    spin that set them off was already counted. A ``pending`` fact says more is
    still to come from this round, so it isn't a loss yet.
    """
    facts = dict(facts or {})
    lost = payout < bet and not bonus_round and not facts.pop("pending", 0)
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
    for t in trophies():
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
