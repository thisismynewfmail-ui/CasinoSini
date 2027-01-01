"""Everything that lives on disk: config, player records, jackpots, photos.

Player records are plain JSON, one folder per player. Any change to a record goes
through ``edit_user``, which holds that player's lock from read to write, so two
requests arriving together (ten plinko crystals, say) can never lose an update.
"""
import base64
import binascii
import contextlib
import json
import os
import threading
import time
from typing import Any, Dict, Iterator, List, Optional

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.environ.get("CASINO_DATA_DIR") or os.path.join(BASE_DIR, "data")
USERS_DIR = os.path.join(DATA_DIR, "users")
CONFIG_PATH = os.path.join(DATA_DIR, "config.json")
FLOOR_PATH = os.path.join(DATA_DIR, "floor.json")

os.makedirs(USERS_DIR, exist_ok=True)

_config_lock = threading.RLock()
_floor_lock = threading.RLock()
_user_locks: Dict[str, threading.RLock] = {}
_user_locks_guard = threading.Lock()


# ---------------------------------------------------------------------------
# JSON files
# ---------------------------------------------------------------------------

def _read_json(path: str) -> Optional[Dict[str, Any]]:
    try:
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    except (OSError, json.JSONDecodeError):
        return None


def _write_json(path: str, value: Dict[str, Any]) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = f"{path}.{threading.get_ident()}.tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(value, f, indent=2)
    # Windows refuses to replace a file another thread is reading at that instant.
    for attempt in range(20):
        try:
            os.replace(tmp, path)
            return
        except PermissionError:
            if attempt == 19:
                raise
            time.sleep(0.01)


# ---------------------------------------------------------------------------
# Config
# ---------------------------------------------------------------------------

def default_config() -> Dict[str, Any]:
    return {
        "server": {"port": 5005, "lan_visible": True},
        "ui_defaults": {"theme": "shifting", "font_size": 15, "bubble_shape": "square"},
        "casino": {
            "starting_tokens": 1000,
            "min_bet": 5,
            "geniesgold": {
                "jackpot_feed_pct": 1.5,
                "jackpots": {
                    "grand": {"seed": 5000, "base_odds": 100000, "min_bet": 10},
                    "major": {"seed": 500, "base_odds": 10000, "min_bet": 5},
                    "minor": {"seed": 100, "base_odds": 1000, "min_bet": 5},
                    "mini": {"seed": 25, "base_odds": 200, "min_bet": 5},
                },
            },
        },
        "config_version": 2,
    }


def _deep_merge(base: Dict[str, Any], override: Dict[str, Any]) -> Dict[str, Any]:
    out = dict(base)
    for k, v in override.items():
        if isinstance(out.get(k), dict) and isinstance(v, dict):
            out[k] = _deep_merge(out[k], v)
        else:
            out[k] = v
    return out


def load_config() -> Dict[str, Any]:
    with _config_lock:
        saved = _read_json(CONFIG_PATH)
        if saved is None:
            cfg = default_config()
            save_config(cfg)
            return cfg
        return _deep_merge(default_config(), saved)


def save_config(cfg: Dict[str, Any]) -> None:
    with _config_lock:
        cfg["last_saved"] = int(time.time())
        _write_json(CONFIG_PATH, cfg)


# ---------------------------------------------------------------------------
# Players
# ---------------------------------------------------------------------------

EMPTY_STATS = {
    "wins": 0, "losses": 0, "streak": 0, "total_wagered": 0,
    "total_won": 0, "games_played": 0,
}


def _safe_username(username: str) -> str:
    keep = "".join(c for c in username if c.isalnum() or c in "_-.")
    keep = keep.strip(".")
    return keep[:64] or "user"


def user_dir(username: str) -> str:
    return os.path.join(USERS_DIR, _safe_username(username))


def _user_path(username: str) -> str:
    return os.path.join(user_dir(username), "user.json")


def _user_lock(username: str) -> threading.RLock:
    key = _safe_username(username).lower()
    with _user_locks_guard:
        return _user_locks.setdefault(key, threading.RLock())


def new_user(username: str, name: str, email: str, password_hash: str,
             zip_code: str, role: str, tokens: int) -> Dict[str, Any]:
    now = int(time.time())
    return {
        "username": username,
        "name": name or username,
        "email": email.strip(),
        "password_hash": password_hash,
        "zip_code": zip_code.strip(),
        "role": role,
        "ui": {"theme": "shifting", "font_size": 15, "bubble_shape": "square"},
        "tokens": tokens,
        "stats": dict(EMPTY_STATS),
        "stats_by_game": {},
        "avatar_ts": 0,
        "created": now,
        "last_login": now,
    }


def user_exists(username: str) -> bool:
    return os.path.exists(_user_path(username))


def load_user(username: str) -> Optional[Dict[str, Any]]:
    with _user_lock(username):
        return _read_json(_user_path(username))


def save_user(rec: Dict[str, Any]) -> None:
    with _user_lock(rec["username"]):
        _write_json(_user_path(rec["username"]), rec)


@contextlib.contextmanager
def edit_user(username: str) -> Iterator[Dict[str, Any]]:
    """Lock, load, hand over, save. Nothing is saved if the body raises."""
    with _user_lock(username):
        rec = _read_json(_user_path(username))
        if rec is None:
            raise KeyError(username)
        yield rec
        _write_json(_user_path(username), rec)


def list_users() -> List[Dict[str, Any]]:
    out = []
    for name in sorted(os.listdir(USERS_DIR)) if os.path.isdir(USERS_DIR) else []:
        rec = load_user(name)
        if rec and rec.get("username"):
            out.append(rec)
    return out


def find_user_by_email(email: str) -> Optional[str]:
    email = (email or "").strip().lower()
    if not email:
        return None
    for rec in list_users():
        if (rec.get("email") or "").strip().lower() == email:
            return rec["username"]
    return None


# ---------------------------------------------------------------------------
# The floor: progressive jackpots and the big-win feed, shared by everyone
# ---------------------------------------------------------------------------

FEED_SPLIT = {"grand": 0.50, "major": 0.25, "minor": 0.15, "mini": 0.10}
WINS_KEPT = 40


class Floor:
    """Jackpot pools and recent big wins, saved so a restart never resets them."""

    def __init__(self) -> None:
        self._data: Optional[Dict[str, Any]] = None

    def _load(self, seeds: Dict[str, float]) -> Dict[str, Any]:
        if self._data is None:
            saved = _read_json(FLOOR_PATH) or {}
            pools = saved.get("jackpots") or {}
            self._data = {
                "jackpots": {t: float(pools.get(t, seeds[t])) for t in FEED_SPLIT},
                "wins": list(saved.get("wins") or [])[-WINS_KEPT:],
            }
        return self._data

    def pools(self, seeds: Dict[str, float]) -> Dict[str, float]:
        with _floor_lock:
            return {t: round(v, 2) for t, v in self._load(seeds)["jackpots"].items()}

    def feed(self, chips: float, seeds: Dict[str, float]) -> Dict[str, float]:
        with _floor_lock:
            pools = self._load(seeds)["jackpots"]
            for tier, share in FEED_SPLIT.items():
                pools[tier] += chips * share
            _write_json(FLOOR_PATH, self._data)
            return {t: round(v, 2) for t, v in pools.items()}

    def take(self, tier: str, seeds: Dict[str, float]) -> int:
        """Empty a pool to its winner and start it again from the seed."""
        with _floor_lock:
            pools = self._load(seeds)["jackpots"]
            amount = int(pools[tier])
            pools[tier] = float(seeds[tier])
            _write_json(FLOOR_PATH, self._data)
            return amount

    def add_win(self, win: Dict[str, Any], seeds: Dict[str, float]) -> None:
        with _floor_lock:
            data = self._load(seeds)
            data["wins"] = (data["wins"] + [win])[-WINS_KEPT:]
            _write_json(FLOOR_PATH, data)

    def wins(self, seeds: Dict[str, float]) -> List[Dict[str, Any]]:
        with _floor_lock:
            return list(reversed(self._load(seeds)["wins"]))


floor = Floor()


# ---------------------------------------------------------------------------
# Profile photos
# ---------------------------------------------------------------------------

PROFILE_IMG_KINDS = ("user",)


def profile_image_path(username: str, which: str = "user") -> str:
    which = which if which in PROFILE_IMG_KINDS else "user"
    return os.path.join(user_dir(username), "profile_imgs", f"{which}_current.jpg")


def save_profile_image(username: str, which: str, blob: bytes) -> int:
    ts = int(time.time())
    with edit_user(username) as rec:
        path = profile_image_path(username, which)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        tmp = path + ".tmp"
        with open(tmp, "wb") as f:
            f.write(blob)
        os.replace(tmp, path)
        rec["avatar_ts"] = ts
    return ts


def remove_profile_image(username: str, which: str) -> None:
    with edit_user(username) as rec:
        with contextlib.suppress(OSError):
            os.remove(profile_image_path(username, which))
        rec["avatar_ts"] = 0


def decode_image(data_url: Any) -> Optional[bytes]:
    """Bytes of a ``data:`` URL, if they really are a JPEG or PNG."""
    if not isinstance(data_url, str) or not data_url.startswith("data:") or "," not in data_url:
        return None
    try:
        blob = base64.b64decode(data_url.split(",", 1)[1])
    except (ValueError, binascii.Error):
        return None
    return blob if blob[:3] == b"\xff\xd8\xff" or blob[:8] == b"\x89PNG\r\n\x1a\n" else None
