"""Getaway: ramps clear as often as they say, and every exit returns the same."""
import math
import random
import time
import unittest
from unittest import mock

from app.games import getaway
from tests.test_api import Casino

FLIGHT = getaway.FLIGHT


class Ramps(unittest.TestCase):
    def test_schedule(self):
        rng = random.Random(1)
        for _ in range(500):
            ramps = FLIGHT.ramps(rng)
            times = [at for at, _ in ramps]
            self.assertTrue(getaway.FIRST[0] <= times[0] <= getaway.FIRST[1])
            self.assertTrue(all(getaway.GAP[0] - 0.02 <= b - a <= getaway.GAP[1] + 0.02 for a, b in zip(times, times[1:])))
            self.assertTrue(all(boost in getaway.RAMPS for _, boost in ramps))
            self.assertGreaterEqual(FLIGHT.raw(times[-1] + getaway.GAP[1], ramps), FLIGHT.cap * 0.99)

    def test_a_ramp_clears_one_time_in_its_boost(self):
        rng = random.Random(2)
        for boost in getaway.RAMPS:
            met = cleared = 0
            ramps = [[4.0, boost]]
            for _ in range(160_000):
                how = FLIGHT.finish({"point": FLIGHT.draw(rng), "ramps": ramps})
                met += how["at"] >= 4.0
                cleared += how["at"] > 4.0
            self.assertAlmostEqual(cleared / met, 1 / boost, delta=0.01)

    def test_every_exit_returns_the_same(self):
        rng, n = random.Random(3), 160_000
        plans = {"early": lambda r: 1.5, "before the first ramp": lambda r: r[0][0] - 0.05,
                 "after it": lambda r: r[0][0] + 0.05, "after the second": lambda r: r[1][0] + 0.05}
        paid = dict.fromkeys(plans, 0.0)
        for _ in range(n):
            ramps, point = FLIGHT.ramps(rng), FLIGHT.draw(rng)
            end = FLIGHT.finish({"point": point, "ramps": ramps})["at"]
            for name, plan in plans.items():
                t = plan(ramps)
                paid[name] += FLIGHT.multiplier(t, ramps) if t < end else 0
        for name, total in paid.items():
            self.assertAlmostEqual(total / n, FLIGHT.edge, delta=0.035, msg=name)

    def test_cleared_counts_only_ramps_behind(self):
        ramps = [[2.0, 1.5], [5.0, 2.0]]
        before, after = FLIGHT.multiplier(1.99, ramps), FLIGHT.multiplier(2.0, ramps)
        self.assertEqual([FLIGHT.cleared(m, ramps) for m in (0, before, after, 999)], [0, 0, 1, 2])


class Chase(Casino):
    def drive(self, point, ramps, **kw):
        with mock.patch.object(FLIGHT, "draw", return_value=point), mock.patch.object(FLIGHT, "ramps", return_value=ramps):
            r = self.post("/api/play/getaway/start", bet=100, **kw)
        self.assertTrue(r["ok"], r)
        return r

    def test_missed_ramp(self):
        r = self.drive(1.2, [[0.5, 1.5]])
        self.assertEqual(r["ramps"], [[0.5, 1.5]])
        self.assertNotIn("point", r)
        w = self.get(f"/api/play/getaway/wait?round={r['round']}")
        short = math.floor(math.exp(FLIGHT.rate * 0.5) * 100) / 100
        self.assertEqual((w["result"], w["ramp"], w["point"], w["payout"]), ("crash", 0, short, 0))

    def test_cleared_ramp_pays_the_leap(self):
        r = self.drive(50.0, [[0.4, 2.0]]); time.sleep(0.6)
        c = self.post("/api/play/getaway/cashout", round=r["round"])
        self.assertEqual(c["result"], "cashed"); self.assertGreater(c["pay"], 2.0)
        self.assertIsNone(c["ramp"])
        self.assertEqual(self.rec()["daily"]["counts"].get("jumps"), 1)

    def test_auto_target_inside_a_leap(self):
        r = self.drive(50.0, [[0.4, 2.0]], auto=1.5)
        w = self.get(f"/api/play/getaway/wait?round={r['round']}")
        self.assertEqual(w["result"], "auto"); self.assertAlmostEqual(w["pay"], 2 * math.exp(FLIGHT.rate * 0.4), delta=0.011)


if __name__ == "__main__":
    unittest.main()
