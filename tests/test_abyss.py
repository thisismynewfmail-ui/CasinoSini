"""Abyss: both halves are fair, and half stays banked whatever happens to the rest."""
import json
import random
import re
import time
import unittest
from unittest import mock

from app.games import abyss, chips
from tests.test_api import Casino

FLIGHT = abyss.FLIGHT


class Odds(unittest.TestCase):
    def test_every_split_returns_the_same(self):
        rng, n = random.Random(5), 300_000
        points = [FLIGHT.draw(rng) for _ in range(n)]
        for first, second in ((1.2, 1.5), (1.5, 4.0), (2.0, 10.0), (3.0, 3.0)):
            paid = sum(0.5 * first * (p >= first) + 0.5 * second * (p >= second) for p in points)
            self.assertAlmostEqual(paid / n, FLIGHT.edge, delta=0.03)


class Dive(Casino):
    def dive(self, point, **kw):
        with mock.patch.object(FLIGHT, "draw", return_value=point):
            r = self.post("/api/play/abyss/start", bet=100, **kw)
        self.assertTrue(r["ok"], r)
        return r

    def half(self, r, **kw):
        return self.post("/api/play/abyss/cashout", round=r["round"], half=True, **kw)

    def test_half_then_surface(self):
        r = self.dive(50.0); time.sleep(0.5)
        h = self.half(r)
        self.assertEqual(h["result"], "half")
        self.assertEqual(h["secured"], chips(50, h["pay"]))
        self.assertEqual(self.chips(), 900)                     # paid when the dive is over
        self.assertFalse(self.half(r)["ok"])
        time.sleep(0.4)
        c = self.post("/api/play/abyss/cashout", round=r["round"])
        self.assertEqual(c["payout"], h["secured"] + chips(50, c["pay"]))
        rewards = sum(t["reward"] for t in c["events"]["trophies"]) + (c["events"]["level_up"] or {}).get("reward", 0)
        self.assertEqual(self.chips(), 900 + c["payout"] + rewards)
        self.assertIn("Diving Bell", [t["name"] for t in c["events"]["trophies"]])

    def test_half_survives_the_hull(self):
        r = self.dive(1.1); time.sleep(0.3)
        h = self.half(r)
        w = self.get(f"/api/play/abyss/wait?round={r['round']}")
        self.assertEqual((w["result"], w["payout"], w["point"]), ("crash", h["secured"], 1.1))
        self.assertEqual(self.rec()["stats"]["losses"], 1)

    def test_reload_finds_the_banked_half(self):
        r = self.dive(50.0); time.sleep(0.3)
        h = self.half(r)
        page = self.web.get("/game/abyss").get_data(as_text=True)
        boot = json.loads(re.search(r'id="boot">(.*?)</script>', page, re.S).group(1))
        self.assertEqual((boot["open"]["secured"], boot["open"]["half_pay"], boot["open"]["round"]), (h["secured"], h["pay"], r["round"]))
        self.assertTrue(boot["rules"]["halves"])
        self.assertNotIn("point", boot["open"])

    def test_auto_takes_the_rest(self):
        r = self.dive(50.0, auto=1.1); time.sleep(0.2)
        h = self.half(r)
        w = self.get(f"/api/play/abyss/wait?round={r['round']}")
        self.assertEqual((w["result"], w["payout"]), ("auto", h["secured"] + 55))


if __name__ == "__main__":
    unittest.main()
