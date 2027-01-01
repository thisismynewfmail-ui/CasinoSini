"""Neon Casino: pages and API.

The browser only ever asks to play. Outcomes come from the game modules, rewards
from ``economy``, and both are saved through ``store`` before the reply is sent, so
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

from . import economy, store
from .games import FAMILIES, GAMES
from .games.core import Refused, as_int
from .table import Table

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


def jackpot_seeds(casino: Dict[str, Any]) -> Dict[str, float]:
    return {tier: rule["seed"] for tier, rule in casino["geniesgold"]["jackpots"].items()}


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


def settle_flights(username: str, casino: Dict[str, Any]) -> None:
    """Settle any flight that ended while nobody was watching, in its own save."""
    rec = store.load_user(username)
    if not rec or not any(GAMES[g].flight for g in rec.get("open") or {} if g in GAMES):
        return
    with store.edit_user(username) as rec:
        for game in GAMES.values():
            if game.flight:
                game.flight.settle_due(Table(rec, casino, game))


# ---------------------------------------------------------------------------
# App
# ---------------------------------------------------------------------------

def create_app(base_dir: str) -> Flask:
    app = Flask(__name__, template_folder=os.path.join(base_dir, "templates"),
                static_folder=os.path.join(base_dir, "static"))
    app.json.sort_keys = False
    app.jinja_env.policies["json.dumps_kwargs"] = {}       # the order of games is the order of the street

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

    @app.errorhandler(404)
    def missing(_err):
        if request.path.startswith("/api/"):
            return jsonify({"ok": False, "error": "There's nothing here."}), 404
        if request.path.startswith("/static/"):
            return "", 404
        return render_template("forbidden.html", title="Wrong turn",
                               text="There's nothing at this address."), 404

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
            "games": [g.card() for g in GAMES.values()], "families": FAMILIES,
        }, starting=int(casino["starting_tokens"]), games=list(GAMES.values()))

    @app.route("/lobby")
    def lobby():
        rec = current_user()
        if not rec:
            return redirect(url_for("login"))
        casino = casino_config()
        return render_template("lobby.html", user=public_user(rec), boot={
            "user": public_user(rec), "state": hud(rec, casino), "min_bet": int(casino["min_bet"]),
            "starting": int(casino["starting_tokens"]), "floor": floor_view(rec, casino),
            "records": rec.get("stats_by_game") or {}, "open": list(rec.get("open") or {}),
            "games": [g.card() for g in GAMES.values()], "families": FAMILIES,
        })

    def floor_view(rec: Dict[str, Any], casino: Dict[str, Any]) -> Dict[str, Any]:
        seeds = jackpot_seeds(casino)
        wins = store.floor.wins(seeds)
        hits: Dict[str, Any] = {}
        for win in wins:                     # newest first, so the first per game is its latest
            hits.setdefault(win["game"], win)
        return {"pools": store.floor.pools(seeds), "wins": wins[:12], "hits": hits,
                "bonus": economy.bonus_state(rec, casino), "quests": economy.quest_state(rec),
                "trophies": economy.trophy_state(rec), "board": leaderboard(rec["username"])}

    @app.route("/game/<name>")
    def game_page(name: str):
        if name not in GAMES:
            abort(404)
        me = current_user()
        if not me:
            return redirect(url_for("login"))
        casino, game = casino_config(), GAMES[name]
        settle_flights(me["username"], casino)
        rec = store.load_user(me["username"])
        table = Table(rec, casino, game)
        boot = {
            "game": name, "world": game.world, "user": public_user(rec), "state": hud(rec, casino),
            "min_bet": int(casino["min_bet"]), "starting": int(casino["starting_tokens"]),
            "rules": game.rules(table), "open": game.resume(table.open) if table.open else None,
            **game.page(rec),
        }
        return render_template(f"games/{name}.html", boot=boot, game=game)

    @app.route("/admincontrols")
    def admincontrols():
        rec = current_user()
        if not rec:
            return redirect(url_for("login"))
        if rec.get("role") != "admin":
            return render_template("forbidden.html"), 403
        return render_template("admin.html", boot={"config": get_config(), "me": rec["username"]})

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

    # ----------------------- Play ------------------------------------------

    @app.post("/api/play/<name>")
    @app.post("/api/play/<name>/<action>")
    @player
    def play(me: str, name: str, action: str = "play"):
        game = GAMES.get(name)
        if not game or action not in game.actions:
            abort(404)
        d, casino = body(), casino_config()
        if game.flight and action == "start":
            settle_flights(me, casino)
        with store.edit_user(me) as rec:
            result = game.actions[action](Table(rec, casino, game), d)
            return ok(**result, state=hud(rec, casino))

    @app.get("/api/play/<name>/wait")
    @player
    def play_wait(me: str, name: str):
        """Held open until a flight ends, then says how it went."""
        game = GAMES.get(name)
        if not game or not game.flight:
            abort(404)
        flight, round_id, casino = game.flight, request.args.get("round") or "", casino_config()
        while True:
            with store.edit_user(me) as rec:
                table = Table(rec, casino, game)
                flight.settle_due(table)
                f = table.open
                if not f or f["id"] != round_id:
                    last = table.last or {}
                    if last.get("round") != round_id:
                        raise Refused("That one has been and gone.", 404)
                    return ok(**last, state=hud(rec, casino))
                ends = f["start"] + flight.finish(f)["at"]
                signal = flight.signals.setdefault(round_id, threading.Event())
            signal.wait(max(0.0, ends - time.time()) + 0.002)

    @app.get("/api/geniesgold/jackpots")
    def api_jackpots():
        casino = casino_config()
        return ok(pools=store.floor.pools(jackpot_seeds(casino)), config=casino["geniesgold"]["jackpots"])

    # ----------------------- Rewards ---------------------------------------

    @app.post("/api/reset_tokens")
    @player
    def api_reset_tokens(me: str):
        """A fresh stack for a player who can't cover the minimum bet."""
        casino = casino_config()
        settle_flights(me, casino)
        with store.edit_user(me) as rec:
            if rec.get("open"):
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
        if "daily_bonus" in cfg["casino"]:
            cfg["casino"]["daily_bonus"] = max(
                0, as_int(cfg["casino"]["daily_bonus"], "The nightly bonus must be a number."))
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
        by_game = {g: {"plays": 0, "wagered": 0, "won": 0} for g in GAMES}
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
            "by_game": [{"game": g, "name": GAMES[g].name, **v} for g, v in by_game.items()],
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
        for tier in gg["jackpots"]:
            for key, low in (("seed", 0), ("base_odds", 1), ("min_bet", 1)):
                if isinstance(sent.get(tier), dict) and key in sent[tier]:
                    gg["jackpots"][tier][key] = max(
                        low, as_int(sent[tier][key], f"{tier.title()} {key} must be a number."))
        set_config(cfg)
        return ok(config=gg, pools=store.floor.pools(jackpot_seeds(cfg["casino"])))

    return app

