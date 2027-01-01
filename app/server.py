"""Neon Casino: pages and API.

The browser only ever asks to play. Outcomes come from ``games``, rewards from
``economy``, and both are saved through ``store`` before the reply is sent, so
what the animation shows is always what has already been paid.
"""
import copy
import functools
import mimetypes
import os
import secrets
import threading
import time
from typing import Any, Dict, List, Optional

from flask import Flask, abort, jsonify, redirect, render_template, request, send_file, session, url_for
from werkzeug.security import check_password_hash, generate_password_hash

from . import economy, games, store

# Windows can have .js registered as text/plain, which browsers refuse to run as a module.
for _type, _ext in (("text/javascript", ".js"), ("text/css", ".css"),
                    ("image/svg+xml", ".svg"), ("font/woff2", ".woff2")):
    mimetypes.add_type(_type, _ext)

ACTIVE_WINDOW_SEC = 120
PROFILE_IMG_MAX_BYTES = 1_500_000
PASSWORD_METHOD = "pbkdf2:sha256:300000"

_config_cache: Dict[str, Any] = {}
_config_lock = threading.RLock()
_activity: Dict[str, float] = {}
_activity_lock = threading.Lock()
_signup_lock = threading.Lock()
_landed: Dict[str, threading.Event] = {}


class Refused(Exception):
    """A request the house turns down. Nothing it touched is saved."""

    def __init__(self, message: str, status: int = 400, **extra: Any) -> None:
        super().__init__(message)
        self.message, self.status, self.extra = message, status, extra


# ---------------------------------------------------------------------------
# Config and activity
# ---------------------------------------------------------------------------

def get_config() -> Dict[str, Any]:
    with _config_lock:
        if not _config_cache:
            _config_cache.update(store.load_config())
        return copy.deepcopy(_config_cache)


def set_config(cfg: Dict[str, Any]) -> None:
    with _config_lock:
        store.save_config(cfg)
        _config_cache.clear()
        _config_cache.update(cfg)


def casino_config() -> Dict[str, Any]:
    return get_config()["casino"]


def jackpot_rules(casino: Dict[str, Any]) -> Dict[str, Dict[str, Any]]:
    return casino["geniesgold"]["jackpots"]


def jackpot_seeds(casino: Dict[str, Any]) -> Dict[str, float]:
    return {tier: rule["seed"] for tier, rule in jackpot_rules(casino).items()}


def _touch(username: str) -> None:
    with _activity_lock:
        _activity[username] = time.time()


def active_users() -> List[str]:
    cutoff = time.time() - ACTIVE_WINDOW_SEC
    with _activity_lock:
        return [u for u, t in _activity.items() if t >= cutoff]


# ---------------------------------------------------------------------------
# Request helpers
# ---------------------------------------------------------------------------

def body() -> Dict[str, Any]:
    data = request.get_json(silent=True)
    return data if isinstance(data, dict) else {}


def as_int(value: Any, message: str) -> int:
    if isinstance(value, bool):
        raise Refused(message)
    try:
        return int(value)
    except (TypeError, ValueError, OverflowError):
        raise Refused(message) from None


def current_user() -> Optional[Dict[str, Any]]:
    username = session.get("username")
    rec = store.load_user(username) if username else None
    if rec:
        _touch(rec["username"])
    return rec


def player(view):
    """API routes for signed-in players. The view receives their username."""
    @functools.wraps(view)
    def wrapped(*args, **kwargs):
        rec = current_user()
        if not rec:
            raise Refused("You're signed out. Sign in to keep playing.", 401)
        return view(rec["username"], *args, **kwargs)
    return wrapped


def admin(view):
    @functools.wraps(view)
    def wrapped(*args, **kwargs):
        rec = current_user()
        if not rec or rec.get("role") != "admin":
            raise Refused("Admin only.", 403)
        return view(*args, **kwargs)
    return wrapped


PUBLIC_FIELDS = ("username", "name", "email", "role", "zip_code", "ui", "tokens",
                 "stats", "avatar_ts", "created", "last_login")


def public_user(rec: Dict[str, Any]) -> Dict[str, Any]:
    return {k: rec.get(k) for k in PUBLIC_FIELDS}


# ---------------------------------------------------------------------------
# Player state as the browser sees it
# ---------------------------------------------------------------------------

def begin_session(rec: Dict[str, Any]) -> None:
    stats = economy.stats_of(rec)
    session.clear()
    session["username"] = rec["username"]
    session["sit"] = [int(time.time()), stats["total_wagered"], stats["total_won"], stats["games_played"]]


def session_state(stats: Dict[str, Any]) -> Dict[str, Any]:
    """This sitting: chips won minus chips bet. Bonuses and rewards don't count."""
    sit = session.get("sit")
    if not sit:
        sit = [int(time.time()), stats["total_wagered"], stats["total_won"], stats["games_played"]]
        session["sit"] = sit
    started, wagered, won, rounds = sit
    return {
        "elapsed_sec": max(0, int(time.time()) - started),
        "net": (stats["total_won"] - won) - (stats["total_wagered"] - wagered),
        "rounds": max(0, stats["games_played"] - rounds),
    }


def hud(rec: Dict[str, Any], casino: Dict[str, Any]) -> Dict[str, Any]:
    stats = economy.stats_of(rec)
    quests = economy.quest_state(rec)
    return {
        "tokens": int(rec.get("tokens") or 0),
        "stats": stats,
        "level": economy.level_state(stats),
        "lamp": economy.lamp_state(rec, casino),
        "quests_ready": quests["ready"] + int(quests["match"]["ready"]),
        "session": session_state(stats),
    }


def leaderboard(me: str, limit: int = 8) -> Dict[str, Any]:
    active = set(active_users())
    rows = []
    for u in store.list_users():
        level = economy.level_state(economy.stats_of(u))
        rows.append({
            "username": u["username"], "name": u.get("name") or u["username"],
            "tokens": int(u.get("tokens") or 0), "avatar_ts": u.get("avatar_ts") or 0,
            "active": u["username"] in active, "level": level["level"], "title": level["title"],
        })
    rows.sort(key=lambda r: -r["tokens"])
    for i, row in enumerate(rows):
        row["rank"] = i + 1
    mine = next((r for r in rows if r["username"] == me), None)
    return {"leaderboard": rows[:limit], "mine": mine, "me": me,
            "ahead": rows[mine["rank"] - 2] if mine and mine["rank"] > 1 else None,
            "total_players": len(rows), "active_now": len(active)}


# ---------------------------------------------------------------------------
# Rounds
# ---------------------------------------------------------------------------

def open_rounds(rec: Dict[str, Any]) -> Dict[str, Any]:
    return rec.setdefault("open", {})


def place(rec: Dict[str, Any], amount: Any, casino: Dict[str, Any], cost: float = 1.0) -> List[int]:
    """Check a bet and take it from the balance. Returns [bet, chips it cost]."""
    bet = as_int(amount, "Enter a bet in whole chips.")
    minimum = int(casino["min_bet"])
    if bet < minimum:
        raise Refused(f"The minimum bet is {minimum} chips.")
    stake = games.chips(bet, cost)
    if stake > int(rec.get("tokens") or 0):
        raise Refused("Not enough chips for that bet.", short=True)
    economy.take_bet(rec, stake)
    return [bet, stake]


def finish(rec: Dict[str, Any], game: str, bet: int, payout: int, pay: float,
           casino: Dict[str, Any], facts: Optional[Dict[str, int]] = None,
           kind: str = "win", bonus_round: bool = False) -> Dict[str, Any]:
    events = economy.settle(rec, game, bet, payout, pay, casino, facts, bonus_round)
    if kind == "jackpot" or (payout > bet and (pay >= 5 or payout >= 500)):
        store.floor.add_win({
            "name": rec.get("name") or rec["username"], "username": rec["username"],
            "avatar_ts": rec.get("avatar_ts") or 0, "game": game,
            "payout": payout, "pay": round(pay, 2), "kind": kind, "ts": int(time.time()),
        }, jackpot_seeds(casino))
    return events


def crash_outcome(flight: Dict[str, Any], now: float) -> Optional[str]:
    """"auto", "crash", or None while the rocket is still climbing."""
    auto = flight.get("auto")
    if auto and auto <= flight["point"]:
        return "auto" if now >= flight["start"] + games.crash_seconds(auto) else None
    return "crash" if now >= flight["start"] + games.crash_seconds(flight["point"]) else None


def crash_land(rec: Dict[str, Any], outcome: str, pay: float, casino: Dict[str, Any]) -> Dict[str, Any]:
    flight = open_rounds(rec).pop("crash")
    payout = games.chips(flight["bet"], pay) if pay else 0
    facts = {"crash_2x": int(pay >= 2), "crash_5x": int(pay >= 5)}
    events = finish(rec, "crash", flight["bet"], payout, pay, casino, facts)
    points = (rec.get("crash_points") or [])[-19:] + [flight["point"]]
    rec["crash_points"] = points
    result = {"round": flight["id"], "result": outcome, "pay": pay, "payout": payout,
              "bet": flight["bet"], "point": flight["point"], "events": events}
    rec["last_flight"] = result
    signal = _landed.pop(flight["id"], None)
    if signal:
        signal.set()
    return result


def crash_settle_due(rec: Dict[str, Any], casino: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    flight = open_rounds(rec).get("crash")
    outcome = crash_outcome(flight, time.time()) if flight else None
    if not outcome:
        return None
    return crash_land(rec, outcome, flight["auto"] if outcome == "auto" else 0, casino)


def crash_settle_stale(username: str, casino: Dict[str, Any]) -> None:
    """Settle a flight that ended while nobody was watching, in its own save."""
    with store.edit_user(username) as rec:
        crash_settle_due(rec, casino)


def mines_view(game: Dict[str, Any]) -> Dict[str, Any]:
    gems, bombs = len(game["gems"]), game["bombs"]
    left = games.MINES_TILES - bombs - gems
    return {
        "round": game["id"], "bet": game["bet"], "bombs": bombs, "gems": game["gems"],
        "pay": games.mines_multiplier(bombs, gems),
        "payout": games.chips(game["bet"], games.mines_multiplier(bombs, gems)) if gems else 0,
        "next_pay": games.mines_multiplier(bombs, gems + 1) if left else None,
        "safe": round(left / (games.MINES_TILES - gems), 4),
    }


def mines_ladder(bombs: int) -> List[float]:
    return [games.mines_multiplier(bombs, n) for n in range(1, games.MINES_TILES - bombs + 1)]


def open_for_page(rec: Dict[str, Any], game: str) -> Any:
    """Anything unfinished in this game, without giving away how it ends."""
    rounds = open_rounds(rec)
    if game == "mines" and rounds.get("mines"):
        return mines_view(rounds["mines"])
    if game == "crash" and rounds.get("crash"):
        f = rounds["crash"]
        return {"round": f["id"], "bet": f["bet"], "auto": f["auto"],
                "elapsed": max(0.0, time.time() - f["start"])}
    if game == "geniesgold" and rounds.get("wish"):
        return wish_offer(rounds["wish"])
    return None


def wish_offer(wish: Dict[str, Any]) -> Dict[str, Any]:
    return {"bet": wish["bet"], "scatters": wish["scatters"], "options": [
        {"id": key, "name": rule["name"], "mult": rule["mult"], "wilds": bool(rule["wilds"]),
         "spins": games.wish_spins(key, wish["scatters"])} for key, rule in games.WISHES.items()]}


def game_rules(game: str, casino: Dict[str, Any]) -> Dict[str, Any]:
    """Tables the page needs to draw the game and its odds sheet."""
    if game == "geniesgold":
        scatter = games.scatter_odds()
        return {
            "strips": games.SLOT_STRIPS, "lines": games.PAYLINES, "pays": games.SLOT_PAYS,
            "power_cost": games.POWER_COST,
            "blessing_in": round(1 / games.BLESSING_CHANCE),
            "power_blessing_in": round(1 / games.POWER_BLESSING_CHANCE),
            "wish_in": round(1 / sum(p for n, p in scatter.items() if n >= 3)),
            "jackpots": jackpot_rules(casino), "pools": store.floor.pools(jackpot_seeds(casino)),
            "feed": casino["geniesgold"]["jackpot_feed_pct"],
        }
    if game == "crash":
        return {"rate": games.CRASH_RATE, "max": games.CRASH_MAX, "return": games.CRASH_RETURN}
    if game == "mines":
        return {"tiles": games.MINES_TILES, "return": games.MINES_RETURN,
                "ladders": {b: mines_ladder(b) for b in range(1, games.MINES_MAX_BOMBS + 1)}}
    if game == "plinko":
        odds = games.plinko_odds()
        return {"rows": games.PLINKO_ROWS, "tables": games.PLINKO_TABLES, "odds": odds,
                "returns": {k: games.table_return(v, odds) for k, v in games.PLINKO_TABLES.items()}}
    return {"wheels": games.WHEELS,
            "returns": {k: games.table_return(v) for k, v in games.WHEELS.items()}}


# ---------------------------------------------------------------------------
# App
# ---------------------------------------------------------------------------

def create_app(base_dir: str) -> Flask:
    app = Flask(__name__, template_folder=os.path.join(base_dir, "templates"),
                static_folder=os.path.join(base_dir, "static"))
    app.json.sort_keys = False

    secret_path = os.path.join(store.DATA_DIR, ".session_secret")
    if not os.path.exists(secret_path):
        with open(secret_path, "wb") as f:
            f.write(secrets.token_bytes(32))
    with open(secret_path, "rb") as f:
        app.secret_key = f.read()

    with _config_lock:
        _config_cache.clear()
        _config_cache.update(store.load_config())

    @app.errorhandler(Refused)
    def refused(err: Refused):
        return jsonify({"ok": False, "error": err.message, **err.extra}), err.status

    def ok(**fields: Any):
        return jsonify({"ok": True, **fields})

    # ----------------------- Pages ----------------------------------------

    @app.route("/favicon.ico")
    def favicon():
        return send_file(os.path.join(app.static_folder, "img", "favicon.svg"),
                         mimetype="image/svg+xml", max_age=86400)

    @app.route("/")
    def root():
        return redirect(url_for("lobby" if session.get("username") else "login"))

    @app.route("/login")
    def login():
        if current_user():
            return redirect(url_for("lobby"))
        casino = casino_config()
        return render_template("login.html", boot={
            "starting": int(casino["starting_tokens"]),
            "pools": store.floor.pools(jackpot_seeds(casino)),
        }, starting=int(casino["starting_tokens"]))

    @app.route("/lobby")
    def lobby():
        rec = current_user()
        if not rec:
            return redirect(url_for("login"))
        casino = casino_config()
        return render_template("lobby.html", user=public_user(rec), boot={
            "user": public_user(rec), "state": hud(rec, casino), "min_bet": int(casino["min_bet"]),
            "starting": int(casino["starting_tokens"]), "floor": floor_view(rec, casino),
            "records": rec.get("stats_by_game") or {},
        })

    def floor_view(rec: Dict[str, Any], casino: Dict[str, Any]) -> Dict[str, Any]:
        seeds = jackpot_seeds(casino)
        return {"pools": store.floor.pools(seeds), "wins": store.floor.wins(seeds)[:12],
                "bonus": economy.bonus_state(rec, casino), "quests": economy.quest_state(rec),
                "trophies": economy.trophy_state(rec), "board": leaderboard(rec["username"])}

    @app.route("/game/<name>")
    def game(name: str):
        if name not in games.GAMES:
            abort(404)
        rec = current_user()
        if not rec:
            return redirect(url_for("login"))
        casino = casino_config()
        with store.edit_user(rec["username"]) as rec:
            crash_settle_due(rec, casino)
            boot = {
                "game": name, "user": public_user(rec), "state": hud(rec, casino),
                "min_bet": int(casino["min_bet"]), "starting": int(casino["starting_tokens"]),
                "rules": game_rules(name, casino), "open": open_for_page(rec, name),
                "history": rec.get("crash_points") or [] if name == "crash" else [],
            }
        return render_template(f"games/{name}.html", user=public_user(rec), boot=boot, game=name,
                               game_name=games.GAME_NAMES[name])

    @app.route("/admincontrols")
    def admincontrols():
        rec = current_user()
        if not rec:
            return redirect(url_for("login"))
        if rec.get("role") != "admin":
            return render_template("forbidden.html"), 403
        return render_template("admin.html", user=public_user(rec), config=get_config())

    # ----------------------- Accounts -------------------------------------

    @app.post("/api/signup")
    def api_signup():
        d = body()
        f = {k: str(d.get(k) or "").strip() for k in
             ("username", "username2", "name", "email", "zip_code")}
        password, password2 = str(d.get("password") or ""), str(d.get("password2") or "")
        if not all([*f.values(), password, password2]):
            raise Refused("All fields are required.")
        if f["username"] != f["username2"]:
            raise Refused("Usernames do not match.")
        if password != password2:
            raise Refused("Passwords do not match.")
        if not 2 <= len(f["username"]) <= 32:
            raise Refused("Username must be 2–32 characters.")
        if not any(c.isalnum() for c in f["username"]):
            raise Refused("Username needs at least one letter or number.")
        if "@" not in f["email"] or "." not in f["email"]:
            raise Refused("Email looks invalid.")
        with _signup_lock:
            if store.user_exists(f["username"]):
                raise Refused("That username is taken.")
            if store.find_user_by_email(f["email"]):
                raise Refused("That email is already registered.")
            first = not store.list_users()
            rec = store.new_user(
                f["username"], f["name"], f["email"],
                generate_password_hash(password, method=PASSWORD_METHOD), f["zip_code"],
                "admin" if first else "base", int(casino_config()["starting_tokens"]))
            store.save_user(rec)
        begin_session(rec)
        return ok(user=public_user(rec), first_admin=first)

    @app.post("/api/login")
    def api_login():
        d = body()
        ident, password = str(d.get("identifier") or "").strip(), str(d.get("password") or "")
        if not ident or not password:
            raise Refused("Username/email and password are required.")
        username = ident if store.user_exists(ident) else store.find_user_by_email(ident)
        if not username:
            raise Refused("No account found.")
        with store.edit_user(username) as rec:
            if rec.get("password_hash"):
                good = check_password_hash(rec["password_hash"], password)
            else:
                good = secrets.compare_digest(str(rec.get("password") or "").encode(), password.encode())
            if not good:
                raise Refused("Incorrect password.")
            if "password" in rec:      # an older account: swap the readable password for a hash
                rec["password_hash"] = generate_password_hash(password, method=PASSWORD_METHOD)
                del rec["password"]
            rec["last_login"] = int(time.time())
        begin_session(rec)
        return ok(user=public_user(rec))

    @app.post("/api/logout")
    def api_logout():
        session.clear()
        return ok()

    @app.get("/api/me")
    @player
    def api_me(me: str):
        rec = store.load_user(me)
        return ok(user=public_user(rec), **hud(rec, casino_config()))

    @app.get("/api/balance")
    @player
    def api_balance(me: str):
        return ok(tokens=int(store.load_user(me).get("tokens") or 0))

    @app.get("/api/stats")
    @player
    def api_stats(me: str):
        rec = store.load_user(me)
        return ok(stats=economy.stats_of(rec), by_game=rec.get("stats_by_game") or {})

    @app.post("/api/user/settings")
    @player
    def api_user_settings(me: str):
        d = body()
        with store.edit_user(me) as rec:
            if "zip_code" in d:
                rec["zip_code"] = str(d["zip_code"] or "").strip()
            if isinstance(d.get("ui"), dict):
                for k in ("theme", "font_size", "bubble_shape"):
                    if k in d["ui"]:
                        rec.setdefault("ui", {})[k] = d["ui"][k]
        return ok(user=public_user(rec))

    @app.post("/api/user/profile_image")
    @player
    def api_profile_image(me: str):
        d = body()
        which = str(d.get("which") or "").strip().lower()
        if which not in store.PROFILE_IMG_KINDS:
            raise Refused("which must be 'user'.")
        blob = store.decode_image(d.get("data_url"))
        if not blob:
            raise Refused("That file isn't a JPEG or PNG image.")
        if len(blob) > PROFILE_IMG_MAX_BYTES:
            raise Refused("Image too large (must be under 1.5 MB).")
        return ok(which=which, ts=store.save_profile_image(me, which, blob))

    @app.post("/api/user/profile_image/remove")
    @player
    def api_profile_image_remove(me: str):
        which = str(body().get("which") or "").strip().lower()
        if which not in store.PROFILE_IMG_KINDS:
            raise Refused("which must be 'user'.")
        store.remove_profile_image(me, which)
        return ok()

    def photo(username: str):
        path = store.profile_image_path(username)
        if not os.path.exists(path):
            abort(404)
        with open(path, "rb") as f:
            png = f.read(8) == b"\x89PNG\r\n\x1a\n"
        return send_file(path, mimetype="image/png" if png else "image/jpeg", max_age=86400)

    @app.get("/api/user/profile_image/<which>")
    @player
    def api_profile_image_get(me: str, which: str):
        if which not in store.PROFILE_IMG_KINDS:
            abort(404)
        return photo(me)

    @app.get("/api/user/avatar/<username>")
    @player
    def api_user_avatar(me: str, username: str):
        return photo(username)

    # ----------------------- Play: Genie's Gold ----------------------------

    @app.post("/api/play/slots")
    @player
    def play_slots(me: str):
        d, casino = body(), casino_config()
        seeds, power = jackpot_seeds(casino), bool(d.get("power"))
        with store.edit_user(me) as rec:
            waiting = open_rounds(rec).get("wish")
            if waiting:
                raise Refused("Your wish is still waiting.", wish=wish_offer(waiting))
            bet, stake = place(rec, d.get("bet"), casino, games.POWER_COST if power else 1.0)
            feed = stake * float(casino["geniesgold"]["jackpot_feed_pct"]) / 100
            pools = store.floor.feed(feed, seeds)
            spin = games.slot_spin(
                blessing=games.POWER_BLESSING_CHANCE if power else games.BLESSING_CHANCE)
            tier = games.jackpot_draw(jackpot_rules(casino), bet, power)
            jackpot = {"tier": tier, "amount": store.floor.take(tier, seeds)} if tier else None
            lines_paid = games.chips(bet, spin["pay"])
            payout = lines_paid + (jackpot["amount"] if jackpot else 0)
            facts = {"reels": 1, "blessings": int(bool(spin["wilds"])), "jackpot": int(bool(tier)),
                     "wish": int(len(spin["scatters"]) >= 3)}
            offer = None
            if facts["wish"]:
                open_rounds(rec)["wish"] = {"bet": bet, "scatters": len(spin["scatters"])}
                offer = wish_offer(open_rounds(rec)["wish"])
            events = finish(rec, "geniesgold", stake, payout, payout / bet, casino, facts,
                            kind="jackpot" if jackpot else "win")
            return ok(**spin, bet=bet, stake=stake, lines_paid=lines_paid, payout=payout,
                      jackpot=jackpot, wish=offer, pools=pools, events=events, state=hud(rec, casino))

    @app.post("/api/play/slots/wish")
    @player
    def play_wish(me: str):
        choice, casino = str(body().get("wish") or ""), casino_config()
        if choice not in games.WISHES:
            raise Refused("Pick one of the three wishes.")
        with store.edit_user(me) as rec:
            waiting = open_rounds(rec).pop("wish", None)
            if not waiting:
                raise Refused("There's no wish waiting.")
            feature = games.wish_play(choice, waiting["scatters"])
            bet = waiting["bet"]
            payout = games.chips(bet, feature["pay"])
            events = finish(rec, "geniesgold", bet, payout, feature["pay"], casino, bonus_round=True)
            return ok(**feature, bet=bet, payout=payout, events=events, state=hud(rec, casino))

    @app.get("/api/geniesgold/jackpots")
    def api_jackpots():
        casino = casino_config()
        return ok(pools=store.floor.pools(jackpot_seeds(casino)), config=jackpot_rules(casino))

    # ----------------------- Play: wheel and plinko ------------------------

    @app.post("/api/play/wheel")
    @player
    def play_wheel(me: str):
        d, casino = body(), casino_config()
        wheel = str(d.get("wheel") or "classic")
        if wheel not in games.WHEELS:
            raise Refused("Unknown wheel.")
        with store.edit_user(me) as rec:
            bet, _ = place(rec, d.get("bet"), casino)
            spin = games.wheel_spin(wheel)
            payout = games.chips(bet, spin["pay"])
            facts = {"wheel_2x": int(spin["pay"] >= 2),
                     "wheel_top": int(spin["pay"] == max(games.WHEELS[wheel]))}
            events = finish(rec, "wheel", bet, payout, spin["pay"], casino, facts)
            return ok(**spin, bet=bet, payout=payout, events=events, state=hud(rec, casino))

    @app.post("/api/play/plinko")
    @player
    def play_plinko(me: str):
        d, casino = body(), casino_config()
        risk = str(d.get("risk") or "medium")
        if risk not in games.PLINKO_TABLES:
            raise Refused("Unknown risk level.")
        with store.edit_user(me) as rec:
            bet, _ = place(rec, d.get("bet"), casino)
            drop = games.plinko_drop(risk)
            payout = games.chips(bet, drop["pay"])
            facts = {"drops": 1, "plinko_5x": int(drop["pay"] >= 5),
                     "edge": int(drop["slot"] in (0, games.PLINKO_ROWS))}
            events = finish(rec, "plinko", bet, payout, drop["pay"], casino, facts)
            return ok(**drop, bet=bet, payout=payout, events=events, state=hud(rec, casino))

    # ----------------------- Play: crash -----------------------------------

    @app.post("/api/play/crash/start")
    @player
    def crash_start(me: str):
        d, casino = body(), casino_config()
        auto = None
        if d.get("auto"):
            try:
                auto = round(float(d["auto"]), 2)
            except (TypeError, ValueError):
                raise Refused("Auto cash-out needs a number like 2.00.") from None
            if not 1.01 <= auto <= games.CRASH_MAX:
                raise Refused(f"Auto cash-out can be 1.01× to {games.CRASH_MAX:.0f}×.")
        crash_settle_stale(me, casino)
        with store.edit_user(me) as rec:
            if open_rounds(rec).get("crash"):
                raise Refused("Your last flight is still in the air.",
                              open=open_for_page(rec, "crash"))
            bet, _ = place(rec, d.get("bet"), casino)
            flight = {"id": secrets.token_hex(8), "bet": bet, "auto": auto,
                      "point": games.crash_point(), "start": time.time()}
            open_rounds(rec)["crash"] = flight
            _landed[flight["id"]] = threading.Event()
            return ok(round=flight["id"], bet=bet, auto=auto, state=hud(rec, casino))

    @app.get("/api/play/crash/wait")
    @player
    def crash_wait(me: str):
        """Held open until the flight ends, then says how. This is how the page
        learns the crash point: it is never sent while it still matters."""
        flight_id, casino = request.args.get("round") or "", casino_config()
        while True:
            with store.edit_user(me) as rec:
                crash_settle_due(rec, casino)
                flight = open_rounds(rec).get("crash")
                if not flight or flight["id"] != flight_id:
                    last = rec.get("last_flight") or {}
                    if last.get("round") != flight_id:
                        raise Refused("That flight has been and gone.", 404)
                    return ok(**last, state=hud(rec, casino))
                auto = flight["auto"] if flight["auto"] and flight["auto"] <= flight["point"] else None
                ends = flight["start"] + games.crash_seconds(auto or flight["point"])
                signal = _landed.setdefault(flight_id, threading.Event())
            signal.wait(max(0.0, ends - time.time()) + 0.002)

    @app.post("/api/play/crash/cashout")
    @player
    def crash_cashout(me: str):
        d, casino = body(), casino_config()
        now = time.time()
        with store.edit_user(me) as rec:
            flight = open_rounds(rec).get("crash")
            if not flight or flight["id"] != d.get("round"):
                last = rec.get("last_flight") or {}
                if last.get("round") and last.get("round") == d.get("round"):
                    return ok(**last, state=hud(rec, casino))
                raise Refused("No flight to cash out of.")
            if crash_outcome(flight, now):
                return ok(**crash_settle_due(rec, casino), state=hud(rec, casino))
            climbed = now - flight["start"]
            pay = games.crash_multiplier(climbed)
            # Pay the number that was on screen at the click, if the trip here explains the gap.
            try:
                shown = math_floor2(float(d.get("shown") or 0))
            except (TypeError, ValueError):
                shown = 0.0
            if games.crash_multiplier(climbed - 0.5) <= shown < pay:
                pay = max(1.0, shown)
            return ok(**crash_land(rec, "cashed", pay, casino), state=hud(rec, casino))

    # ----------------------- Play: mines -----------------------------------

    @app.post("/api/play/mines/start")
    @player
    def mines_start(me: str):
        d, casino = body(), casino_config()
        bombs = as_int(d.get("bombs"), "Pick how many bombs to hide.")
        if not 1 <= bombs <= games.MINES_MAX_BOMBS:
            raise Refused(f"Pick 1 to {games.MINES_MAX_BOMBS} bombs.")
        with store.edit_user(me) as rec:
            if open_rounds(rec).get("mines"):
                raise Refused("You have a board in play.", open=open_for_page(rec, "mines"))
            bet, _ = place(rec, d.get("bet"), casino)
            board = {"id": secrets.token_hex(8), "bet": bet, "bombs": bombs,
                     "board": games.mines_board(bombs), "gems": []}
            open_rounds(rec)["mines"] = board
            return ok(**mines_view(board), state=hud(rec, casino))

    def mines_end(rec: Dict[str, Any], casino: Dict[str, Any], hit: Optional[int]) -> Dict[str, Any]:
        board = open_rounds(rec).pop("mines")
        gems = len(board["gems"])
        pay = 0 if hit is not None else games.mines_multiplier(board["bombs"], gems)
        payout = games.chips(board["bet"], pay) if pay else 0
        sweep = hit is None and gems == games.MINES_TILES - board["bombs"]
        facts = {"gems": gems, "mines_5": int(hit is None and gems >= 5), "sweep": int(sweep)}
        events = finish(rec, "mines", board["bet"], payout, pay, casino, facts)
        return {"over": True, "hit": hit, "board": board["board"], "gems": board["gems"],
                "pay": pay, "payout": payout, "bet": board["bet"], "sweep": sweep, "events": events}

    @app.post("/api/play/mines/reveal")
    @player
    def mines_reveal(me: str):
        d, casino = body(), casino_config()
        with store.edit_user(me) as rec:
            board = open_rounds(rec).get("mines")
            if not board or board["id"] != d.get("round"):
                raise Refused("That board is finished.")
            tile = as_int(d.get("tile"), "Pick a tile.")
            if not 0 <= tile < games.MINES_TILES or tile in board["gems"]:
                raise Refused("Pick an uncovered tile.")
            if tile in board["board"]:
                return ok(**mines_end(rec, casino, tile), state=hud(rec, casino))
            board["gems"].append(tile)
            if len(board["gems"]) == games.MINES_TILES - board["bombs"]:
                return ok(**mines_end(rec, casino, None), tile=tile, state=hud(rec, casino))
            return ok(over=False, tile=tile, **mines_view(board))

    @app.post("/api/play/mines/cashout")
    @player
    def mines_cashout(me: str):
        casino = casino_config()
        with store.edit_user(me) as rec:
            board = open_rounds(rec).get("mines")
            if not board or board["id"] != body().get("round"):
                raise Refused("That board is finished.")
            if not board["gems"]:
                raise Refused("Uncover a gem first.")
            return ok(**mines_end(rec, casino, None), state=hud(rec, casino))

    # ----------------------- Rewards ---------------------------------------

    @app.post("/api/reset_tokens")
    @player
    def api_reset_tokens(me: str):
        """A fresh stack for a player who can't cover the minimum bet."""
        casino = casino_config()
        crash_settle_stale(me, casino)
        with store.edit_user(me) as rec:
            if open_rounds(rec):
                raise Refused("Finish your open round first.")
            if int(rec.get("tokens") or 0) >= int(casino["min_bet"]):
                raise Refused("You still have chips to play.")
            rec["tokens"] = int(casino["starting_tokens"])
            return ok(**hud(rec, casino), state=hud(rec, casino))

    @app.get("/api/daily_bonus")
    @player
    def api_daily_bonus(me: str):
        return ok(bonus=economy.bonus_state(store.load_user(me), casino_config()))

    @app.post("/api/daily_bonus")
    @player
    def api_daily_bonus_claim(me: str):
        casino = casino_config()
        with store.edit_user(me) as rec:
            amount = economy.claim_bonus(rec, casino)
            if amount is None:
                raise Refused("Already collected today.")
            return ok(amount=amount, bonus=economy.bonus_state(rec, casino), state=hud(rec, casino))

    @app.get("/api/loyalty")
    @player
    def api_loyalty(me: str):
        return ok(lamp=economy.lamp_state(store.load_user(me), casino_config()))

    @app.post("/api/loyalty/claim")
    @player
    def api_loyalty_claim(me: str):
        casino = casino_config()
        with store.edit_user(me) as rec:
            lamp = economy.lamp_state(rec, casino)
            if not lamp["ready"]:
                raise Refused("The lamp isn't full yet.")
            rec["loyalty_claimed_tier"] = lamp["filled"]
            rec["tokens"] += lamp["reward"]
            return ok(reward=lamp["reward"], lamps=lamp["ready"], state=hud(rec, casino))

    @app.post("/api/quests/claim")
    @player
    def api_quest_claim(me: str):
        casino, quest_id = casino_config(), str(body().get("id") or "")
        with store.edit_user(me) as rec:
            reward = (economy.claim_match(rec) if quest_id == "match"
                      else economy.claim_quest(rec, quest_id))
            if reward is None:
                raise Refused("That reward isn't ready.")
            return ok(reward=reward, quests=economy.quest_state(rec), state=hud(rec, casino))

    @app.get("/api/progression")
    @player
    def api_progression(me: str):
        rec, casino = store.load_user(me), casino_config()
        return ok(state=hud(rec, casino), bonus=economy.bonus_state(rec, casino),
                  quests=economy.quest_state(rec), trophies=economy.trophy_state(rec))

    @app.get("/api/floor")
    @player
    def api_floor(me: str):
        rec, casino = store.load_user(me), casino_config()
        return ok(state=hud(rec, casino), floor=floor_view(rec, casino))

    @app.get("/api/session_stats")
    @player
    def api_session_stats(me: str):
        return ok(session=session_state(economy.stats_of(store.load_user(me))))

    @app.get("/api/leaderboard")
    @player
    def api_leaderboard(me: str):
        return ok(**leaderboard(me))

    @app.get("/api/recent_wins")
    @player
    def api_recent_wins(me: str):
        return ok(wins=store.floor.wins(jackpot_seeds(casino_config()))[:12])

    @app.get("/api/public_stats")
    def api_public_stats():
        casino = casino_config()
        return ok(players=len(store.list_users()), active_now=len(active_users()),
                  pools=store.floor.pools(jackpot_seeds(casino)),
                  starting_tokens=int(casino["starting_tokens"]))

    # ----------------------- Admin -----------------------------------------

    @app.get("/api/admin/config")
    @admin
    def api_admin_config():
        return ok(config=get_config())

    @app.post("/api/admin/config")
    @admin
    def api_admin_config_save():
        sent = body().get("config")
        cfg = get_config()
        for section in ("server", "casino", "ui_defaults"):
            if isinstance(sent, dict) and isinstance(sent.get(section), dict):
                changes = {k: v for k, v in sent[section].items() if k != "geniesgold"}
                cfg[section].update(changes)
        port = as_int(cfg["server"].get("port"), "Port must be a number.")
        if not 1024 <= port <= 65535:
            raise Refused("Port must be between 1024 and 65535.")
        cfg["server"]["port"] = port
        cfg["server"]["lan_visible"] = bool(cfg["server"].get("lan_visible", True))
        cfg["casino"]["starting_tokens"] = max(
            100, as_int(cfg["casino"].get("starting_tokens"), "Starting chips must be a number."))
        cfg["casino"]["min_bet"] = max(
            1, as_int(cfg["casino"].get("min_bet"), "Minimum bet must be a number."))
        set_config(cfg)
        return ok(config=get_config())

    @app.get("/api/admin/users")
    @admin
    def api_admin_users():
        active = set(active_users())
        return ok(users=[{
            "username": u["username"], "name": u.get("name"), "email": u.get("email"),
            "role": u.get("role", "base"), "tokens": int(u.get("tokens") or 0),
            "stats": economy.stats_of(u), "level": economy.level_state(economy.stats_of(u))["level"],
            "active": u["username"] in active, "created": u.get("created"),
            "last_login": u.get("last_login"),
        } for u in store.list_users()])

    @app.get("/api/admin/stats")
    @admin
    def api_admin_stats():
        users = store.list_users()
        stats = [economy.stats_of(u) for u in users]
        top = max(users, key=lambda u: int(u.get("tokens") or 0), default=None)
        by_game = {g: {"plays": 0, "wagered": 0, "won": 0} for g in games.GAMES}
        for u in users:
            for g, s in (u.get("stats_by_game") or {}).items():
                if g in by_game:
                    for k in by_game[g]:
                        by_game[g][k] += int(s.get(k) or 0)
        active = active_users()
        return ok(stats={
            "ts": int(time.time()), "status": "online",
            "total_users": len(users), "admin_count": sum(u.get("role") == "admin" for u in users),
            "active_users": len(active), "active_usernames": active,
            "active_window_sec": ACTIVE_WINDOW_SEC,
            "total_tokens": sum(int(u.get("tokens") or 0) for u in users),
            "richest": {"username": (top.get("name") or top["username"]) if top else None,
                        "tokens": int(top.get("tokens") or 0) if top else 0},
            "total_wagered": sum(s["total_wagered"] for s in stats),
            "total_won": sum(s["total_won"] for s in stats),
            "total_wins": sum(s["wins"] for s in stats),
            "total_losses": sum(s["losses"] for s in stats),
            "total_games": sum(s["games_played"] for s in stats),
            "by_game": [{"game": g, "name": games.GAME_NAMES[g], **v} for g, v in by_game.items()],
        })

    @app.post("/api/admin/user_role")
    @admin
    def api_admin_user_role():
        d = body()
        username, role = str(d.get("username") or ""), d.get("role")
        if role not in ("admin", "base"):
            raise Refused("Role must be 'admin' or 'base'.")
        if not username or not store.user_exists(username):
            raise Refused("No such user.")
        if role == "base" and [u["username"] for u in store.list_users()
                               if u.get("role") == "admin"] == [username]:
            raise Refused("Cannot demote the only admin.")
        with store.edit_user(username) as rec:
            rec["role"] = role
        return ok()

    @app.post("/api/admin/adjust_tokens")
    @admin
    def api_admin_adjust_tokens():
        d = body()
        username, amount = str(d.get("username") or ""), as_int(d.get("amount", 0), "Invalid amount.")
        if not username or not store.user_exists(username):
            raise Refused("No such user.")
        with store.edit_user(username) as rec:
            balance = int(rec.get("tokens") or 0) + amount
            if balance < 0:
                raise Refused("User cannot have negative chips.")
            rec["tokens"] = balance
        return ok(tokens=balance)

    @app.get("/api/admin/geniesgold_config")
    @admin
    def api_admin_geniesgold_config_get():
        casino = casino_config()
        return ok(config=casino["geniesgold"], pools=store.floor.pools(jackpot_seeds(casino)))

    @app.post("/api/admin/geniesgold_config")
    @admin
    def api_admin_geniesgold_config():
        d, cfg = body(), get_config()
        gg = cfg["casino"]["geniesgold"]
        if "jackpot_feed_pct" in d:
            try:
                gg["jackpot_feed_pct"] = max(0.0, min(10.0, float(d["jackpot_feed_pct"])))
            except (TypeError, ValueError):
                raise Refused("Feed must be a percentage.") from None
        sent = d.get("jackpots") if isinstance(d.get("jackpots"), dict) else {}
        for tier in games.JACKPOT_TIERS:
            for key, low in (("seed", 0), ("base_odds", 1), ("min_bet", 1)):
                if isinstance(sent.get(tier), dict) and key in sent[tier]:
                    gg["jackpots"][tier][key] = max(
                        low, as_int(sent[tier][key], f"{tier.title()} {key} must be a number."))
        set_config(cfg)
        return ok(config=gg, pools=store.floor.pools(jackpot_seeds(cfg["casino"])))

    return app


def math_floor2(value: float) -> float:
    return int(value * 100 + 1e-6) / 100
