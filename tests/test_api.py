"""The API, end to end, against a throwaway data folder."""
import json
import os
import random
import threading
import time
import unittest
from unittest import mock

from app import economy, server, store
from app.games import GAMES, chips, crash, geniesgold, mines, plinko, wheel
from app.table import Table

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


class Casino(unittest.TestCase):
    count = 0

    def setUp(self):
        self.assertIn("casino-test-", store.DATA_DIR)
        self.app = server.create_app(BASE)
        Casino.count += 1
        self.name = f"player{Casino.count}"
        self.web = self.join(self.name)

    def join(self, name):
        web = self.app.test_client()
        r = self.call(web, "/api/signup", username=name, username2=name, name=name.title(),
                      email=f"{name}@example.com", password="pw", password2="pw", zip_code="12345")
        self.assertTrue(r["ok"], r)
        return web

    def call(self, web, url, **data):
        return web.post(url, json=data).get_json()

    def post(self, url, **data):
        return self.call(self.web, url, **data)

    def get(self, url):
        return self.web.get(url).get_json()

    def rec(self):
        return store.load_user(self.name)

    def give(self, **fields):
        with store.edit_user(self.name) as rec:
            rec.update(fields)

    def chips(self):
        return self.rec()["tokens"]


class Accounts(Casino):
    def test_password_is_hashed_and_login_works(self):
        rec = self.rec()
        self.assertNotIn("password", rec)
        self.assertNotIn("pw", rec["password_hash"].split("$")[-1])
        web = self.app.test_client()
        self.assertFalse(self.call(web, "/api/login", identifier=self.name, password="no")["ok"])
        self.assertTrue(self.call(web, "/api/login", identifier=f"{self.name}@EXAMPLE.com", password="pw")["ok"])
        self.assertTrue(web.get("/api/me").get_json()["ok"])
        web.post("/api/logout")
        self.assertEqual(web.get("/api/me").status_code, 401)

    def test_older_account_still_logs_in(self):
        with store.edit_user(self.name) as rec:
            del rec["password_hash"]
            rec["password"] = "1234"
        web = self.app.test_client()
        self.assertFalse(self.call(web, "/api/login", identifier=self.name, password="pw")["ok"])
        self.assertEqual(self.rec()["password"], "1234")
        for _ in range(2):
            self.assertTrue(self.call(web, "/api/login", identifier=self.name, password="1234")["ok"])
        self.assertNotIn("password", self.rec())

    def test_nothing_private_leaves(self):
        self.post("/api/play/mines/start", bet=5, bombs=3)
        for url in ("/api/me", "/lobby", "/game/mines", "/api/leaderboard"):
            text = self.web.get(url).get_data(as_text=True)
            self.assertNotIn("password", text.replace('type="password"', ""))
            self.assertNotIn('"board": [', text)
        self.assertNotIn("board", self.get("/api/me")["user"])

    def test_pages(self):
        for url in ("/lobby", *(f"/game/{g}" for g in GAMES)):
            self.assertEqual(self.web.get(url).status_code, 200, url)
        self.assertEqual(self.web.get("/game/nope").status_code, 404)
        self.assertEqual(self.web.post("/api/play/nope", json={}).status_code, 404)
        self.assertEqual(self.web.post("/api/play/mines/peek", json={}).status_code, 404)
        out = self.app.test_client()
        self.assertEqual(out.get("/login").status_code, 200)
        self.assertEqual(out.get("/lobby").status_code, 302)

    def test_lost_visitors_get_a_page_and_scripts_get_json(self):
        r = self.web.get("/nowhere")
        self.assertEqual(r.status_code, 404)
        self.assertIn("Wrong turn", r.get_data(as_text=True))
        r = self.web.get("/api/nowhere")
        self.assertEqual((r.status_code, r.get_json()["ok"]), (404, False))

    def test_bad_usernames_stay_in_their_folder(self):
        r = self.call(self.app.test_client(), "/api/signup", username="..", username2="..", name="x",
                      email="dots@example.com", password="p", password2="p", zip_code="12345")
        self.assertFalse(r["ok"])
        self.assertTrue(store.user_dir("../../etc").startswith(store.USERS_DIR))


class Bets(Casino):
    def test_bad_bets_cost_nothing(self):
        for bet in (None, "", "x", 0, -50, 4, 10 ** 9, True, [5], 1e400):
            r = self.web.post("/api/play/wheel", data=json.dumps({"bet": bet}), content_type="application/json").get_json()
            self.assertFalse(r["ok"], bet)
        self.assertEqual(self.chips(), 1000)

    def test_the_browser_cannot_name_its_payout(self):
        for url in ("/api/bet", "/api/win", "/api/loss", "/api/geniesgold/jackpot_win"):
            self.assertEqual(self.web.post(url, json={}).status_code, 404)

    def test_wheel_and_plinko_pay_what_they_say(self):
        for _ in range(60):
            for url, extra in (("/api/play/wheel", {"wheel": "steady"}), ("/api/play/plinko", {"risk": "low"})):
                before = self.chips()
                r = self.post(url, bet=10, **extra)
                e = r["events"]
                rewards = sum(t["reward"] for t in e["trophies"]) + (e["level_up"] or {}).get("reward", 0)
                self.assertEqual(r["payout"], chips(10, r["pay"]))
                self.assertEqual(self.chips(), before - 10 + r["payout"] + rewards)
                self.assertEqual(r["state"]["tokens"], self.chips())

    def test_partial_return_is_a_loss_and_even_money_is_a_push(self):
        def spin(pay):
            with mock.patch.object(wheel, "spin", return_value={"segment": 0, "rest": .5, "pay": pay}):
                return self.post("/api/play/wheel", bet=10)["state"]["stats"]
        s = spin(2); self.assertEqual((s["wins"], s["losses"], s["streak"]), (1, 0, 1))
        s = spin(1); self.assertEqual((s["wins"], s["losses"], s["streak"]), (1, 0, 1))
        s = spin(.5); self.assertEqual((s["wins"], s["losses"], s["streak"]), (1, 1, 0))

    def test_simultaneous_drops_all_count(self):
        self.give(tokens=100_000)
        cookie = self.web.get_cookie("session").value

        def drop():
            web = self.app.test_client()
            web.set_cookie("session", cookie)
            for _ in range(10):
                self.assertTrue(self.call(web, "/api/play/plinko", bet=10)["ok"])
        threads = [threading.Thread(target=drop) for _ in range(6)]
        [t.start() for t in threads]; [t.join() for t in threads]
        s = self.rec()["stats"]
        self.assertEqual((s["games_played"], s["total_wagered"]), (60, 600))


class Fractions(unittest.TestCase):
    """Whole chips only, and still exact: what is rounded off one payout is added to a later one."""

    def test_nothing_is_lost_or_made(self):
        table, rng, owed, paid = Table({}, {}, GAMES["plinko"]), random.Random(4), 0.0, 0
        for _ in range(4000):
            bet, pay = rng.choice([5, 7, 10, 33]), rng.choice([0.3, 0.5, 1.07, 1.1, 1.25, 2.36])
            owed += bet * pay
            paid += table.pay(bet, pay)
            self.assertTrue(-1e-3 <= owed - paid < 1, (owed, paid))

    def test_the_smallest_bet_returns_what_any_bet_does(self):
        odds, rng = plinko.odds(), random.Random(9)
        for risk, pays in plinko.TABLES.items():
            table, drops = Table({}, {}, GAMES["plinko"]), rng.choices(pays, odds, k=40_000)
            self.assertAlmostEqual(sum(table.pay(5, p) for p in drops) / 5, sum(drops), delta=1)


class Slots(Casino):
    def spin(self, **over):
        base = {"stops": [0] * 5, "grid": geniesgold.window([0] * 5), "wilds": [], "lines": [], "scatters": [], "pay": 0}
        with mock.patch.object(geniesgold, "spin_reels", return_value={**base, **over}), \
                mock.patch.object(geniesgold, "jackpot_draw", return_value=self.tier):
            return self.post("/api/play/geniesgold", bet=10)
    tier = None

    def test_jackpots_grow_and_pay(self):
        before = store.floor.pools(server.jackpot_seeds(server.casino_config()))
        r = self.spin()
        self.assertGreater(r["pools"]["grand"], before["grand"])
        self.tier, chips = "minor", self.chips()
        r = self.spin()
        self.assertEqual(r["jackpot"], {"tier": "minor", "amount": int(before["minor"])})
        trophies = sum(t["reward"] for t in r["events"]["trophies"])
        self.assertEqual(self.chips(), chips - 10 + r["jackpot"]["amount"] + trophies)
        self.assertEqual(store.floor.pools(server.jackpot_seeds(server.casino_config()))["minor"], 100)
        self.assertEqual(self.get("/api/recent_wins")["wins"][0]["kind"], "jackpot")

    def test_free_spins_are_paid(self):
        r = self.spin(scatters=[[0, 0], [2, 1], [4, 2]])
        self.assertEqual(len(r["wish"]["options"]), 3)
        self.assertEqual(r["state"]["stats"]["losses"], 0)
        again = self.post("/api/play/geniesgold", bet=10)
        self.assertFalse(again["ok"]); self.assertEqual(again["wish"]["scatters"], 3)
        page = self.web.get("/game/geniesgold").get_data(as_text=True)
        self.assertIn('"scatters": 3', page)
        before = self.chips()
        w = self.post("/api/play/geniesgold/wish", wish="power")
        gained = w["payout"] + sum(t["reward"] for t in w["events"]["trophies"]) + (w["events"]["level_up"] or {}).get("reward", 0)
        self.assertEqual(w["payout"], chips(10, sum(s["pay"] for s in w["spins"])))
        self.assertEqual(self.chips(), before + gained)
        self.assertFalse(self.post("/api/play/geniesgold/wish", wish="power")["ok"])

    def test_power_bet_costs_half_more(self):
        with mock.patch.object(geniesgold, "spin_reels", return_value={"stops": [0] * 5, "grid": [], "wilds": [], "lines": [], "scatters": [], "pay": 0}) as s, \
                mock.patch.object(geniesgold, "jackpot_draw", return_value=None):
            r = self.post("/api/play/geniesgold", bet=10, power=True)
        self.assertEqual((r["bet"], r["stake"]), (10, 15))
        self.assertEqual(s.call_args.kwargs["blessing"], geniesgold.POWER_BLESSING_CHANCE)


class Crash(Casino):
    def start(self, point, **kw):
        with mock.patch.object(crash.FLIGHT, "draw", return_value=point):
            return self.post("/api/play/crash/start", bet=100, **kw)

    def test_cash_out(self):
        r = self.start(50.0)
        self.assertNotIn("point", r)
        self.assertEqual(r["state"]["tokens"], 900)
        time.sleep(0.9)
        c = self.post("/api/play/crash/cashout", round=r["round"])
        self.assertEqual(c["result"], "cashed"); self.assertGreater(c["pay"], 1.1)
        self.assertEqual(c["payout"], chips(100, c["pay"]))
        again = self.post("/api/play/crash/cashout", round=r["round"])
        self.assertEqual(again["payout"], c["payout"])
        self.assertEqual(self.rec()["stats"]["games_played"], 1)

    def test_pays_the_number_on_screen(self):
        r = self.start(50.0); time.sleep(1.0)
        c = self.post("/api/play/crash/cashout", round=r["round"], shown=1.13)
        self.assertEqual(c["pay"], 1.13)
        r = self.start(50.0); time.sleep(0.4)
        c = self.post("/api/play/crash/cashout", round=r["round"], shown=40)
        self.assertLess(c["pay"], 1.2)

    def test_crash_and_late_cash_out(self):
        r = self.start(1.05); time.sleep(0.5)
        c = self.post("/api/play/crash/cashout", round=r["round"])
        self.assertEqual((c["result"], c["payout"], c["point"]), ("crash", 0, 1.05))
        self.assertEqual(self.chips(), 900)

    def test_wait_reports_the_end(self):
        r = self.start(1.1); t = time.time()
        w = self.get(f"/api/play/crash/wait?round={r['round']}")
        self.assertEqual((w["result"], w["point"]), ("crash", 1.1))
        self.assertAlmostEqual(time.time() - t, crash.FLIGHT.seconds(1.1), delta=0.25)
        self.assertFalse(self.get("/api/play/crash/wait?round=zzz")["ok"])

    def test_auto_cash_out(self):
        r = self.start(3.0, auto=1.08)
        w = self.get(f"/api/play/crash/wait?round={r['round']}")
        self.assertEqual((w["result"], w["payout"]), ("auto", 108))
        r = self.start(1.04, auto=2)
        self.assertEqual(self.get(f"/api/play/crash/wait?round={r['round']}")["result"], "crash")
        self.assertFalse(self.start(2, auto=1)["ok"])

    def test_abandoned_flight_settles_itself(self):
        self.start(1.03); time.sleep(0.4)
        self.assertTrue(self.start(50.0)["ok"])
        self.assertEqual(self.rec()["stats"]["losses"], 1)
        self.assertFalse(self.start(2.0)["ok"])


class Mines(Casino):
    def start(self, board, bet=100):
        with mock.patch.object(mines, "board", return_value=board):
            return self.post("/api/play/mines/start", bet=bet, bombs=len(board))

    def test_bank(self):
        r = self.start([0, 1, 2]); self.assertNotIn("board", r)
        for tile in (10, 11):
            v = self.post("/api/play/mines/reveal", round=r["round"], tile=tile)
        self.assertFalse(v["over"]); self.assertEqual(v["pay"], mines.multiplier(3, 2))
        self.assertFalse(self.post("/api/play/mines/reveal", round=r["round"], tile=10)["ok"])
        self.assertFalse(self.post("/api/play/mines/start", bet=5, bombs=3)["ok"])
        self.assertIn('"gems": [10, 11]', self.web.get("/game/mines").get_data(as_text=True))
        c = self.post("/api/play/mines/cashout", round=r["round"])
        self.assertEqual(c["payout"], chips(100, mines.multiplier(3, 2)))
        self.assertEqual(c["board"], [0, 1, 2])

    def test_bomb(self):
        r = self.start([7])
        v = self.post("/api/play/mines/reveal", round=r["round"], tile=7)
        self.assertEqual((v["over"], v["hit"], v["payout"]), (True, 7, 0))
        self.assertEqual(self.chips(), 900)

    def test_clean_sweep_banks_itself(self):
        r = self.start(list(range(23)))
        self.post("/api/play/mines/reveal", round=r["round"], tile=23)
        v = self.post("/api/play/mines/reveal", round=r["round"], tile=24)
        self.assertTrue(v["sweep"]); self.assertEqual(v["payout"], chips(100, mines.multiplier(23, 2)))

    def test_cannot_bank_nothing(self):
        r = self.start([7])
        self.assertFalse(self.post("/api/play/mines/cashout", round=r["round"])["ok"])


class Rewards(Casino):
    def test_daily_bonus(self):
        self.assertEqual(self.post("/api/daily_bonus")["amount"], 250)
        self.assertFalse(self.post("/api/daily_bonus")["ok"])
        self.give(last_bonus=economy.today(-1), bonus_streak=3)
        self.assertEqual(self.post("/api/daily_bonus")["amount"], 325)
        self.give(last_bonus=economy.today(-3), bonus_streak=6)
        self.assertEqual(self.post("/api/daily_bonus")["amount"], 250)

    def test_session_net_is_play_only(self):
        self.post("/api/daily_bonus")
        self.assertEqual(self.get("/api/session_stats")["session"]["net"], 0)
        r = self.post("/api/play/wheel", bet=50)
        self.assertEqual(self.get("/api/session_stats")["session"]["net"], r["payout"] - 50)

    def test_lamp(self):
        self.assertFalse(self.post("/api/loyalty/claim")["ok"])
        self.give(stats={**store.EMPTY_STATS, "total_wagered": 2000 + 2500 + 10})
        lamp = self.get("/api/loyalty")["lamp"]
        self.assertEqual((lamp["ready"], lamp["reward"], lamp["to_next"]), (2, 420, 2990))
        before = self.chips()
        self.assertEqual(self.post("/api/loyalty/claim")["reward"], 420)
        self.assertEqual(self.chips(), before + 420)
        self.assertFalse(self.post("/api/loyalty/claim")["ok"])

    def test_quests_and_house_match(self):
        quests = economy.quest_state(self.rec())["quests"]
        self.assertEqual(len(quests), 3)
        self.assertFalse(self.post("/api/quests/claim", id=quests[0]["id"])["ok"])
        every = {q.counter: q.target for row in economy._quest_rows() for q, _ in row}
        self.give(daily={"date": economy.today(), "counts": every, "games": [], "claimed": [], "matched": False,
                          "quests": [q["id"] for q in quests]})
        before, paid = self.chips(), 0
        self.assertFalse(self.post("/api/quests/claim", id="match")["ok"])
        for q in quests:
            paid += self.post("/api/quests/claim", id=q["id"])["reward"]
            self.assertFalse(self.post("/api/quests/claim", id=q["id"])["ok"])
        self.assertEqual(self.post("/api/quests/claim", id="match")["reward"], paid)
        self.assertFalse(self.post("/api/quests/claim", id="match")["ok"])
        self.assertEqual(self.chips(), before + paid * 2)

    def test_jobs_come_with_every_round(self):
        with mock.patch.object(wheel, "spin", return_value={"segment": 0, "rest": 0.5, "pay": 5}):
            state = self.post("/api/play/wheel", bet=10, wheel="classic")["state"]
        jobs = state["jobs"]
        self.assertEqual(len(jobs["quests"]), 3)
        self.assertEqual(jobs["match"]["total"], sum(q["reward"] for q in jobs["quests"]))
        for quest in jobs["quests"]:
            self.assertTrue(quest["game"] is None or quest["game"] in GAMES)

    def test_refill_keeps_rank_and_record(self):
        self.assertFalse(self.post("/api/reset_tokens")["ok"])
        stats = {**store.EMPTY_STATS, "wins": 9, "games_played": 80, "total_wagered": 3000}
        self.give(tokens=3, stats=stats)
        r = self.post("/api/reset_tokens")
        self.assertEqual(r["tokens"], 1000)
        self.assertEqual(self.rec()["stats"]["wins"], 9)
        self.assertGreater(r["state"]["level"]["level"], 1)

    def test_rank_up_pays_once(self):
        self.give(stats={**store.EMPTY_STATS, "games_played": 49}, level_paid=1)
        e = self.post("/api/play/wheel", bet=10)["events"]
        self.assertEqual(e["level_up"], {"level": 2, "title": "Walk-in", "reward": 100})
        self.assertIsNone(self.post("/api/play/wheel", bet=10)["events"]["level_up"])


class Admin(Casino):
    def test_gate_and_tools(self):
        self.assertEqual(self.web.get("/admincontrols").status_code, 403)
        self.assertEqual(self.web.get("/api/admin/users").status_code, 403)
        self.give(role="admin")
        self.assertEqual(self.web.get("/admincontrols").status_code, 200)
        self.assertTrue(self.get("/api/admin/stats")["stats"]["total_users"] >= 1)
        self.assertEqual(self.post("/api/admin/adjust_tokens", username=self.name, amount=500)["tokens"], 1500)
        self.assertFalse(self.post("/api/admin/adjust_tokens", username=self.name, amount=-9999)["ok"])
        self.assertTrue(self.post("/api/admin/user_role", username=self.name, role="admin")["ok"])

    def test_config_round_trip(self):
        self.give(role="admin")
        cfg = self.get("/api/admin/config")["config"]
        cfg["server"]["port"] = 6001
        cfg["casino"]["min_bet"], cfg["casino"]["daily_bonus"] = 7, 300
        saved = self.post("/api/admin/config", config=cfg)["config"]
        self.assertEqual((saved["server"]["port"], saved["casino"]["min_bet"]), (6001, 7))
        self.assertEqual(self.get("/api/daily_bonus")["bonus"]["track"][:2], [300, 325])
        self.assertFalse(self.post("/api/admin/config", config={"casino": {"daily_bonus": "lots"}})["ok"])
        self.assertEqual(saved["casino"]["geniesgold"], cfg["casino"]["geniesgold"])
        self.assertFalse(self.post("/api/admin/config", config={"server": {"port": 80}})["ok"])
        g = self.post("/api/admin/geniesgold_config", jackpot_feed_pct=0, jackpots={"mini": {"seed": 60}})
        self.assertEqual((g["config"]["jackpot_feed_pct"], g["config"]["jackpots"]["mini"]["seed"]), (0, 60))
        self.assertEqual(g["config"]["jackpots"]["mini"]["base_odds"], 200)
        cfg["casino"]["min_bet"], cfg["casino"]["daily_bonus"] = 5, 250
        self.post("/api/admin/config", config=cfg)
        self.post("/api/admin/geniesgold_config", jackpot_feed_pct=1.5, jackpots={"mini": {"seed": 25}})


if __name__ == "__main__":
    unittest.main()
