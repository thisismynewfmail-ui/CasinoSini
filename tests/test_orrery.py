"""The Orrery: what its rings hold, what they return, and how a round settles."""
import os
import random
import unittest
from unittest import mock

from app import server
from app.games import orrery


class Rules(unittest.TestCase):
    def test_returns_are_exact_and_in_range(self):
        # Every house on a ring is equally likely, so these are counts over all 2,800 stops
        self.assertAlmostEqual(orrery.summary("near")["return"], 2703.5 / 2800, places=9)
        self.assertAlmostEqual(orrery.summary("far")["return"], 2701.5 / 2800, places=9)
        for sky in orrery.SKIES:
            s = orrery.summary(sky)
            self.assertTrue(0.95 <= s["return"] <= 0.975)
            self.assertAlmostEqual(s["more"] + s["even"] + s["nothing"], 1)

    def test_a_planet_never_returns_less_than_the_bet(self):
        for sky in orrery.SKIES:
            self.assertEqual([p for p in orrery.outcomes(sky) if 0 < p < 1], [])

    def test_rings(self):
        for sky in orrery.SKIES:
            rings = [orrery.houses(sky, r) for r in range(3)]
            self.assertEqual([len(r) for r in rings], [20, 14, 10])
            self.assertNotIn(orrery.DARK, rings[1] + rings[2])
            for ring in rings:
                self.assertEqual(ring.count("sun"), 1)
                self.assertFalse([i for i in range(len(ring)) if ring[i] == ring[i - 1] != orrery.DARK])

    def test_reading(self):
        self.assertEqual(orrery.reading("near", ["dark", "sun", "sun"])["pay"], 0)
        self.assertEqual(orrery.reading("near", ["sun", "moon", "sun"])["pay"], 6)
        self.assertEqual(orrery.reading("far", ["earth", "saturn", "sun"])["pay"], 15)
        lined = orrery.reading("far", ["sun", "sun", "sun"])
        self.assertTrue(lined["aligned"])
        self.assertEqual(lined["pay"], 365)
        self.assertFalse(orrery.reading("far", ["dark", "moon", "moon"])["aligned"])

    def test_turns_follow_the_rings(self):
        rng, n, paid = random.Random(11), 60_000, 0.0
        for _ in range(n):
            t = orrery.turn("near", rng)
            self.assertEqual(t["bodies"], [orrery.houses("near", r)[i] for r, i in enumerate(t["stops"])])
            paid += t["pay"]
        self.assertAlmostEqual(paid / n, orrery.summary("near")["return"], delta=0.04)


class Play(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        cls.web = server.create_app(root).test_client()
        made = cls.web.post("/api/signup", json={"username": "stargazer", "username2": "stargazer", "name": "Star",
                                                 "email": "star@example.com", "password": "pw", "password2": "pw",
                                                 "zip_code": "12345"}).get_json()
        assert made["ok"], made

    def post(self, **body):
        return self.web.post("/api/play/orrery", json=body).get_json()

    def test_round_settles_what_it_shows(self):
        near = [orrery.houses("near", r) for r in range(3)]
        stops = [near[0].index("saturn"), near[1].index("sun"), near[2].index("sun")]
        before = self.web.get("/api/balance").get_json()["tokens"]
        with mock.patch.object(orrery, "turn", return_value={"stops": stops, **orrery.reading("near", ["saturn", "sun", "sun"])}):
            r = self.post(bet=10, sky="near")
        self.assertEqual((r["pays"], r["pay"], r["payout"]), ([1.5, 2, 3], 9, 90))
        extra = sum(t["reward"] for t in r["events"]["trophies"]) + (r["events"]["level_up"] or {}).get("reward", 0)
        self.assertEqual(r["state"]["tokens"], before - 10 + 90 + extra)

    def test_refusals(self):
        self.assertFalse(self.post(bet=10, sky="nearer")["ok"])
        self.assertFalse(self.post(bet=1)["ok"])
        self.assertFalse(self.post(bet="lots")["ok"])

    def test_page_opens(self):
        page = self.web.get("/game/orrery")
        self.assertEqual(page.status_code, 200)
        self.assertIn('"aligned"', page.get_data(as_text=True))


if __name__ == "__main__":
    unittest.main()
