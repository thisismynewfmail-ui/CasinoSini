"""Lucky Cat: chains, the cap on them, and the exact return."""
import random
import unittest
from itertools import product

from app.games import luckycat as cat


class LuckyCat(unittest.TestCase):
    def test_returns(self):
        for mode in cat.MODES:
            self.assertTrue(0.96 <= cat.returns(mode) <= 0.97, (mode, cat.returns(mode)))

    def test_return_counted_the_long_way(self):
        """Add up every way a chain can go instead of using the closed form."""
        odds = cat.odds()
        for mode, rule in cat.MODES.items():
            pays = [(p, pay) for p, pay in zip(odds, rule["pockets"]) if pay is not cat.AGAIN]
            again = [p for p, pay in zip(odds, rule["pockets"]) if pay is cat.AGAIN]
            total = 0.0
            for n in range(cat.CHAIN):
                for chain in product(again, repeat=n) if len(again) ** n < 800 else [None]:
                    chance = 1.0
                    for p in chain or []:
                        chance *= p
                    if chain is None:
                        chance = sum(again) ** n
                    total += chance * sum(p * pay * 2 ** n for p, pay in pays)
            total += sum(again) ** cat.CHAIN * 2 ** cat.CHAIN
            self.assertAlmostEqual(total, cat.returns(mode), places=9)

    def test_throws(self):
        rng = random.Random(5)
        for mode, rule in cat.MODES.items():
            for _ in range(4000):
                r = cat.launch(mode, rng)
                for i, t in enumerate(r["throws"]):
                    self.assertEqual(sum(t["path"]), t["pocket"])
                    self.assertEqual(t["mult"], 2 ** i)
                    last = i == len(r["throws"]) - 1
                    self.assertEqual(rule["pockets"][t["pocket"]] is cat.AGAIN, not last or r["golden"])
                end = r["throws"][-1]
                self.assertAlmostEqual(r["pay"], 64 if r["golden"] else end["mult"] * rule["pockets"][end["pocket"]])

    def test_golden_cat(self):
        class Middle:                                    # a source of chance that always lands in the middle pocket
            n = 0

            def randrange(self, _):
                self.n += 1
                return self.n % 2
        r = cat.launch("festival", Middle())
        self.assertEqual((r["again"], r["golden"], r["pay"], len(r["throws"])), (6, True, 64, 6))

    def test_play_matches_the_exact_return(self):
        rng, n = random.Random(3), 110_000
        for mode, slack in (("evening", 0.012), ("festival", 0.02), ("fever", 0.045)):
            total = sum(cat.launch(mode, rng)["pay"] for _ in range(n)) / n
            self.assertAlmostEqual(total, cat.returns(mode), delta=slack)


if __name__ == "__main__":
    unittest.main()
