"""Neon Heist: the cascades add up, the odds are what the sheet says, the vault pays."""
import random
import unittest
from unittest import mock

from app.games import heist
from app.games.heist import COLS, DIAL, LADDER, PAYS, ROWS, VAULT, WILD
from tests.test_api import Casino


class Ways(unittest.TestCase):
    def grid(self, *reels):
        """Fill what isn't given with symbols that can't connect."""
        filler = ["van", "mask", "cash", "van", "mask", "cash"]
        return [list(reels[c]) + [filler[c]] * (ROWS - len(reels[c])) if c < len(reels) else [filler[c]] * ROWS
                for c in range(COLS)]

    def test_ways_multiply_and_wilds_stand_in(self):
        wins = heist.ways(self.grid(["laser", "laser"], ["laser", WILD], ["laser"]))
        self.assertEqual([(w["symbol"], w["count"], w["ways"]) for w in wins], [("laser", 3, 4)])
        self.assertAlmostEqual(wins[0]["pay"], 4 * PAYS["laser"][0])
        self.assertEqual(len(wins[0]["cells"]), 5)

    def test_runs_start_on_the_first_reel(self):
        self.assertEqual(heist.ways(self.grid([], ["drill"], ["drill"], ["drill"], ["drill"], ["drill"])), [])

    def test_wilds_never_lead(self):
        self.assertEqual((heist.WEIGHTS[WILD][0], heist.WEIGHTS[WILD][-1]), (0, 0))

    def test_cascades_replay_exactly(self):
        rng = random.Random(1)
        for _ in range(4000):
            drop = heist.drop(rng)
            self.assertEqual(drop["steps"][-1]["wins"], [])
            self.assertAlmostEqual(drop["pay"], sum(s["pay"] for s in drop["steps"]), places=3)
            for n, step in enumerate(drop["steps"]):
                self.assertEqual(step["mult"], LADDER[min(n, 4)])
                self.assertAlmostEqual(step["pay"], sum(w["pay"] for w in step["wins"]) * step["mult"], places=3)
                self.assertTrue(all(reel.count(VAULT) <= 1 for reel in step["grid"]))
                if not step["wins"]:
                    continue
                gone = {(c, r) for w in step["wins"] for c, r in w["cells"]}
                after = drop["steps"][n + 1]["grid"]
                for c in range(COLS):
                    kept = [s for r, s in enumerate(step["grid"][c]) if (c, r) not in gone]
                    self.assertEqual(after[c][ROWS - len(kept):], kept)

    def test_alarm_never_falls_inside_the_vault(self):
        rng = random.Random(2)
        for _ in range(300):
            job = heist.crack(3, rng)
            self.assertIn(job["won"], DIAL[3])
            heard = [s["mult"] for spin in job["spins"] for s in spin["steps"]]
            self.assertEqual(heard, sorted(heard))
            self.assertEqual(len(job["spins"]), min(heist.MAX_SPINS, job["won"] + sum(s["extra"] for s in job["spins"])))


class Return(unittest.TestCase):
    """The whole game can't be written down exactly, so it is played: the first drop
    against its exact value, everything else against the published figure."""

    def test_measured_return(self):
        rng, n = random.Random(20), 110_000
        base = first = opened = 0.0
        found = {}
        for _ in range(n):
            drop = heist.drop(rng)
            base += drop["pay"]
            first += drop["steps"][0]["pay"]
            if len(drop["vaults"]) >= 3:
                opened += 1
                found[len(drop["vaults"])] = found.get(len(drop["vaults"]), 0) + 1
        self.assertAlmostEqual(first / n, heist.first_drop_return(), delta=0.02)
        self.assertAlmostEqual(n / opened, heist.VAULT_IN, delta=20)
        inside = sum(count / opened * sum(heist.crack(v, rng)["pay"] for _ in range(m)) / m
                     for v, count in found.items() for m in [5000 if v == 3 else 500])
        self.assertAlmostEqual(base / n + inside * opened / n, heist.RETURN, delta=0.05)
        self.assertTrue(0.95 <= heist.RETURN <= 0.975)


class Play(Casino):
    def test_pays_what_it_shows(self):
        before = self.chips()
        r = self.post("/api/play/heist", bet=20)
        self.assertEqual(r["payout"], round(20 * r["pay"]))        # every pay is a whole chip on a bet of 20
        gained = sum(t["reward"] for t in r["events"]["trophies"]) + (r["events"]["level_up"] or {}).get("reward", 0)
        self.assertEqual(self.chips(), before - 20 + r["payout"] + gained)
        self.assertEqual(r["state"]["tokens"], self.chips())

    def test_the_vault(self):
        quiet = {"grid": [["van"] * 4] * 6, "wins": [], "mult": 1, "pay": 0}
        three = {"steps": [quiet], "vaults": [[0, 0], [2, 1], [5, 3]], "level": 0, "pay": 0}
        with mock.patch.object(heist, "drop", return_value=three):
            r = self.post("/api/play/heist", bet=20)
        self.assertEqual(r["vault"], {"bet": 20, "vaults": 3, "dial": [8, 10, 12]})
        self.assertEqual(r["state"]["stats"]["losses"], 0)
        again = self.post("/api/play/heist", bet=10)
        self.assertFalse(again["ok"]); self.assertEqual(again["vault"]["vaults"], 3)
        self.assertIn('"vaults": 3', self.web.get("/game/heist").get_data(as_text=True))
        before = self.chips()
        job = self.post("/api/play/heist/vault")
        gained = sum(t["reward"] for t in job["events"]["trophies"]) + (job["events"]["level_up"] or {}).get("reward", 0)
        self.assertEqual(job["payout"], round(20 * sum(s["pay"] for s in job["spins"])))
        self.assertEqual(self.chips(), before + job["payout"] + gained)
        self.assertFalse(self.post("/api/play/heist/vault")["ok"])


if __name__ == "__main__":
    unittest.main()
