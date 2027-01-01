"""Pirate's Cove: the balance of every tide, and a round from landing to sailing."""
import itertools
import random
import unittest
from unittest import mock

from app.games import cove
from tests.test_api import Casino


class Rules(unittest.TestCase):
    def test_a_dig_is_exactly_fair(self):
        for tide, row in cove.TIDES.items():
            self.assertEqual(sum(w * v for w, v in zip(row, cove.VALUES)), 100 * 1000, tide)
            self.assertLess(sum(row), 1000)

    def test_return_after_one_two_and_three_digs(self):
        """Every possible run of finds, weighed by its chance."""
        for tide, row in cove.TIDES.items():
            for digs in (1, 2, 3):
                total = 0.0
                for finds in itertools.product(range(len(row)), repeat=digs):
                    p = 1.0
                    for kind in finds:
                        p *= row[kind] / 1000
                    total += p * cove.worth(list(finds)) if p else 0
                self.assertLessEqual(total, cove.EDGE / 100 + 1e-9)
                self.assertGreater(total, cove.EDGE / 100 - 0.008, (tide, digs))

    def test_stopping_at_a_target_returns_the_same(self):
        rng = random.Random(11)
        for tide, n in (("calm", 20000), ("rough", 40000), ("storm", 60000)):
            paid = 0.0
            for _ in range(n):
                finds = []
                for kind in cove.bury(tide, rng):
                    if kind == cove.SKULL:
                        finds = []
                        break
                    finds.append(kind)
                    if cove.worth(finds) >= 2:
                        break
                paid += cove.worth(finds) if finds else 0
            self.assertAlmostEqual(paid / n, 0.965, delta=0.03, msg=tide)

    def test_overshooting_a_target_costs_nothing(self):
        """Four digs, or home early at 20×: exact, and overshooting the target costs nothing."""
        for tide, row in cove.TIDES.items():
            live, home = {(0,) * len(row): 1.0}, 0.0          # how many of each treasure, to the chance of it
            for _ in range(4):
                ahead = {}
                for counts, p in live.items():
                    for kind, weight in enumerate(row):
                        if weight:
                            key = counts[:kind] + (counts[kind] + 1,) + counts[kind + 1:]
                            ahead[key] = ahead.get(key, 0) + p * weight / 1000
                live = {}
                for counts, p in ahead.items():
                    pay = cove.worth([k for k, n in enumerate(counts) for _ in range(n)])
                    if pay >= 20:
                        home += p * pay
                    else:
                        live[counts] = p
            home += sum(p * cove.worth([k for k, n in enumerate(counts) for _ in range(n)]) for counts, p in live.items())
            self.assertAlmostEqual(home, 0.967, delta=0.004, msg=tide)

    def test_haul(self):
        names = [t[0] for t in cove.TREASURES]
        self.assertEqual(cove.worth([]), 0.97)
        self.assertEqual(cove.worth([names.index("crown")]), 1.94)
        self.assertEqual(cove.worth([names.index("ruby"), names.index("crown")]), 2.91)
        self.assertEqual(cove.worth([names.index("eye")] * 3), 970)

    def test_sand(self):
        sand = cove.bury("storm", random.Random(1))
        self.assertEqual(len(sand), cove.SPOTS)
        self.assertNotIn(0, sand)                     # no doubloons in a storm


class Rounds(Casino):
    def begin(self, sand, bet=100, tide="calm"):
        full = (sand + [0] * cove.SPOTS)[:cove.SPOTS]
        with mock.patch.object(cove, "bury", return_value=full):
            return self.post("/api/play/cove/start", bet=bet, tide=tide)

    def dig(self, r, *spots):
        for spot in spots:
            r = {**r, **self.post("/api/play/cove/dig", round=r["round"], spot=spot)}
        return r

    def test_finds_multiply_and_bank(self):
        r = self.begin([3, 4, 6])
        self.assertEqual((self.chips(), r["pay"], r["payout"]), (900, 0.97, 0))
        self.assertNotIn("sand", r)
        r = self.dig(r, 0)
        self.assertEqual((r["kind"], r["before"], r["pay"]), (3, 0.97, 1.45))
        r = self.dig(r, 1)
        self.assertEqual((r["before"], r["pay"], r["payout"]), (1.45, 2.91, 291))
        page = self.web.get("/game/cove").get_data(as_text=True)
        self.assertIn('"finds": [3, 4]', page)
        self.assertNotIn('"sand": [', page)
        self.assertFalse(self.post("/api/play/cove/dig", round=r["round"], spot=1)["ok"])
        c = self.post("/api/play/cove/cashout", round=r["round"])
        self.assertEqual((c["payout"], c["sand"][2]), (291, 6))
        self.assertEqual(c["state"]["stats"]["wins"], 1)
        self.assertFalse(self.post("/api/play/cove/cashout", round=r["round"])["ok"])

    def test_skull_takes_it(self):
        r = self.dig(self.begin([3, -1]), 0, 1)
        self.assertEqual((r["over"], r["hit"], r["payout"], r["lost"]), (True, 1, 0, 1.45))
        self.assertEqual(r["state"]["stats"]["losses"], 1)

    def test_top_haul_banks_itself(self):
        r = self.dig(self.begin([7] * 6), 0, 1, 2, 3)
        self.assertTrue(r["over"] and r["full"])
        self.assertEqual((r["pay"], r["payout"]), (9700, 970000))                # paid in full, not cut off at 5,000
        self.assertIn("cove_eye", {t["id"] for t in r["events"]["trophies"]})

    def test_refusals(self):
        self.assertFalse(self.post("/api/play/cove/start", bet=100, tide="tsunami")["ok"])
        r = self.begin([])
        self.assertFalse(self.post("/api/play/cove/cashout", round=r["round"])["ok"])
        for spot in (-1, 30, "x", None):
            self.assertFalse(self.post("/api/play/cove/dig", round=r["round"], spot=spot)["ok"])


if __name__ == "__main__":
    unittest.main()
