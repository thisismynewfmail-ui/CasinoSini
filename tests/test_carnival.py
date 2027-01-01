"""Carnival Six: the wheel's segments, the exact return of every number, and settling bets."""
import os
import random
import unittest
from fractions import Fraction
from unittest import mock

from app import server
from app.games import carnival


class Rules(unittest.TestCase):
    def test_wheel(self):
        self.assertEqual(len(carnival.WHEEL), 54)
        self.assertEqual(carnival.counts(), {2: 21, 3: 14, 6: 7, 14: 3, 21: 2, 42: 1, 0: 3, "x2": 2, "x7": 1})
        wheel = carnival.WHEEL
        self.assertFalse([i for i in range(54) if wheel[i] == wheel[i - 1]], "no two neighbours alike")

    def test_every_number_returns_the_same(self):
        # 42/54 straight away, plus 11/54 of a boosted spin, twice at most, then 42/51
        last = Fraction(42, 51)
        for _ in range(carnival.STACK):
            last = Fraction(42, 54) + Fraction(11, 54) * last
        for number in carnival.NUMBERS:
            self.assertEqual(carnival.expected(number), last)
        self.assertTrue(0.95 <= last <= 0.975)

    def test_chains(self):
        rng, n, stacked = random.Random(5), 120_000, 0
        paid = dict.fromkeys(carnival.NUMBERS, 0)
        for _ in range(n):
            r = carnival.spin(rng)
            values = [carnival.WHEEL[s["segment"]] for s in r["chain"]]
            mult = 1
            for v in values[:-1]:
                mult *= carnival.BOOSTS[v]
            self.assertEqual((values[-1], mult), (r["number"], r["mult"]))
            self.assertNotIn(values[-1], carnival.BOOSTS)
            self.assertLessEqual(len(values) - 1, carnival.STACK)
            stacked += len(values) - 1 == carnival.STACK
            if r["number"]:
                paid[r["number"]] += r["number"] * r["mult"]
        self.assertGreater(stacked, 0)
        for number in (2, 3, 6):                      # the rarer numbers swing too widely to check this way
            self.assertAlmostEqual(paid[number] / n, float(carnival.expected(number)), delta=0.05)


class Play(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        cls.web = server.create_app(root).test_client()
        made = cls.web.post("/api/signup", json={"username": "barker", "username2": "barker", "name": "Barker",
                                                 "email": "barker@example.com", "password": "pw", "password2": "pw",
                                                 "zip_code": "12345"}).get_json()
        assert made["ok"], made

    def post(self, spots):
        return self.web.post("/api/play/carnival", json={"spots": spots}).get_json()

    def chips(self):
        return self.web.get("/api/balance").get_json()["tokens"]

    def land(self, number, mult=1, chain=1):
        stops = [{"segment": carnival.WHEEL.index(number), "rest": 0.5}] * chain
        return mock.patch.object(carnival, "spin", return_value={"chain": stops, "number": number, "mult": mult})

    def test_pays_only_the_number_it_lands_on(self):
        before = self.chips()
        with self.land(6, mult=7, chain=2):
            r = self.post({"6": 5, "42": 10, "2": 0})
        self.assertEqual((r["bet"], r["payout"], r["down"]), (15, 5 * 6 * 7, {"6": 5, "42": 10}))
        extra = sum(t["reward"] for t in r["events"]["trophies"]) + (r["events"]["level_up"] or {}).get("reward", 0)
        self.assertEqual(self.chips(), before - 15 + 210 + extra)

    def test_zero_pays_nobody(self):
        with self.land(0):
            r = self.post({str(n): 2 for n in carnival.NUMBERS})
        self.assertEqual((r["bet"], r["payout"]), (12, 0))

    def test_refusals_cost_nothing(self):
        before = self.chips()
        for spots in ({}, {"5": 10}, {"2": -5, "3": 20}, {"2": "ten"}, {"2": 0}, {"2": 1}, [2, 3], None, {"2": 10 ** 9}):
            self.assertFalse(self.post(spots)["ok"], spots)
        self.assertEqual(self.chips(), before)

    def test_history_is_kept(self):
        with self.land(21, mult=2):
            self.post({"2": 5})
        self.assertIn("[21, 2]", self.web.get("/game/carnival").get_data(as_text=True))


if __name__ == "__main__":
    unittest.main()
