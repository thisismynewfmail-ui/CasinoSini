"""Temple Climb: rules, returns and the round from first step to summit."""
import random
import unittest
from unittest import mock

from app.games import chips, temple
from tests.test_api import Casino


class Rules(unittest.TestCase):
    def test_every_floor_returns_the_same(self):
        for level in temple.LEVELS:
            for floor, pay in enumerate(temple.ladder(level), 1):
                value = temple.chance(level, floor) * pay
                self.assertLessEqual(value, temple.RETURN + 1e-9)
                self.assertGreater(value, temple.RETURN - 0.008, (level, floor))

    def test_traps_are_evenly_spread(self):
        rng, n = random.Random(5), 8000
        for level, (doors, traps) in temple.LEVELS.items():
            hits = [0] * doors
            for _ in range(n // temple.FLOORS):
                tower = temple.build(level, rng)
                self.assertEqual(len(tower), temple.FLOORS)
                for floor in tower:
                    self.assertEqual(len(set(floor)), traps)
                    for door in floor:
                        hits[door] += 1
            for h in hits:
                self.assertAlmostEqual(h / (n // temple.FLOORS * temple.FLOORS), traps / doors, delta=0.03)


class Rounds(Casino):
    TOWER = [[0]] * 9

    def begin(self, level="easy", bet=100, tower=None):
        with mock.patch.object(temple, "build", return_value=tower or [list(f) for f in self.TOWER]):
            return self.post("/api/play/temple/start", bet=bet, level=level)

    def climb(self, r, *doors):
        for door in doors:
            r = {**r, **self.post("/api/play/temple/step", round=r["round"], door=door)}
        return r

    def test_climb_and_bank(self):
        r = self.begin()
        self.assertEqual(self.chips(), 900)
        self.assertNotIn("traps", r)
        r = self.climb(r, 1, 2, 3)
        self.assertEqual((r["floor"], r["path"], r["pay"]), (3, [1, 2, 3], temple.multiplier("easy", 3)))
        page = self.web.get("/game/temple").get_data(as_text=True)
        self.assertIn('"path": [1, 2, 3]', page)
        self.assertNotIn('"traps": [[', page)
        self.assertFalse(self.post("/api/play/temple/start", bet=5)["ok"])
        c = self.post("/api/play/temple/cashout", round=r["round"])
        self.assertEqual(c["payout"], chips(100, temple.multiplier("easy", 3)))
        self.assertEqual(len(c["traps"]), 9)
        self.assertEqual(c["state"]["stats"]["wins"], 1)
        self.assertFalse(self.post("/api/play/temple/cashout", round=r["round"])["ok"])

    def test_trap_ends_it(self):
        r = self.climb(self.begin(), 1, 0)
        self.assertEqual((r["over"], r["hit"], r["payout"]), (True, 0, 0))
        self.assertEqual(r["state"]["stats"]["losses"], 1)
        self.assertFalse(self.post("/api/play/temple/step", round=r["round"], door=1)["ok"])

    def test_summit_pays_itself(self):
        r = self.climb(self.begin("hard"), *[1] * 9)
        self.assertTrue(r["summit"])
        self.assertEqual(r["payout"], chips(100, temple.multiplier("hard", 9)))
        self.assertEqual({"temple_bank", "temple_summit", "temple_hard"} - {t["id"] for t in r["events"]["trophies"]}, set())

    def test_refusals(self):
        self.assertFalse(self.post("/api/play/temple/start", bet=100, level="silly")["ok"])
        r = self.begin("hard")
        for door in (2, -1, "x", None):
            self.assertFalse(self.post("/api/play/temple/step", round=r["round"], door=door)["ok"])
        self.assertFalse(self.post("/api/play/temple/cashout", round=r["round"])["ok"])
        self.assertEqual(self.chips(), 900)


if __name__ == "__main__":
    unittest.main()
