"""Dragon's Hoard: lines both ways, and a hoard whose worth is known exactly."""
import itertools
import random
import unittest
from unittest import mock

from app.games import dragon
from app.games.dragon import BREATHS, CELLS, COIN, COLS, HOARD, PAYLINES, PAYS, ROWS, STRIPS, SYMBOLS, WAKE, WILD
from tests.test_api import Casino


class Lines(unittest.TestCase):
    def row(self, *symbols):
        """That row across the middle, nothing else that pays."""
        filler = [["egg", "crown"], ["helm", "shield"], ["egg", "crown"], ["helm", "shield"], ["egg", "crown"]]
        grid = [[filler[c][0], symbols[c], filler[c][1]] for c in range(COLS)]
        return [(w["line"], w["side"], w["symbol"], w["count"]) for w in dragon.line_wins(grid) if w["line"] == 0]

    def test_both_ways(self):
        self.assertEqual(self.row("ring", "ring", "ring", "horn", "goblet"), [(0, 1, "ring", 3)])
        self.assertEqual(self.row("goblet", "ring", "horn", "horn", "horn"), [(0, -1, "horn", 3)])
        self.assertEqual(self.row("ring", "ring", WILD, "horn", "horn"), [(0, 1, "ring", 3), (0, -1, "horn", 3)])
        self.assertEqual(self.row(*["ring"] * 5), [(0, 1, "ring", 5)])
        self.assertEqual(self.row("ring", "ring", COIN, "ring", "ring"), [])

    def test_line_return_against_every_combination(self):
        """One line, all ten symbols on all five reels, weighed by how often each shows."""
        share = [{s: strip.count(s) / len(strip) for s in SYMBOLS} for strip in STRIPS]
        total = 0.0
        for row in itertools.product(SYMBOLS, repeat=COLS):
            p = 1.0
            for c, s in enumerate(row):
                p *= share[c][s]
            if p:
                grid = [[None, s, None] for s in row]
                total += p * sum(w["pay"] for w in dragon.line_wins(grid) if w["line"] == 0)
        self.assertAlmostEqual(total * len(PAYLINES), dragon.line_return(), places=9)

    def test_strips(self):
        self.assertEqual({len(s) for s in STRIPS}, {40})
        self.assertNotIn(WILD, STRIPS[0] + STRIPS[-1])
        for strip in STRIPS:
            self.assertEqual(set(PAYS) - set(strip), set())


class Hoard(unittest.TestCase):
    def test_chances_add_up(self):
        self.assertAlmostEqual(sum(dragon.coin_odds().values()), 1)
        self.assertAlmostEqual(sum(dragon.starts().values()), 1)

    def test_return(self):
        o = dragon.odds()
        self.assertTrue(0.95 <= o["return"] <= 0.975, o)
        self.assertAlmostEqual(1 / o["wake"], 99, delta=1)

    def test_the_sum_matches_play(self):
        rng, n, worth, full = random.Random(8), 30_000, 0, 0
        for _ in range(n):
            played = dragon.wake([[i // ROWS, i % ROWS, dragon._coin(rng)] for i in range(WAKE)], rng)
            worth += played["pay"]
            full += played["full"]
        a, b, filled = dragon.hoard_table()[WAKE, BREATHS]
        self.assertAlmostEqual(worth / n, a * WAKE * dragon.coin_mean() + b, delta=1.2)
        self.assertAlmostEqual(full / n, filled, delta=0.002)

    def test_every_breath_replays(self):
        rng = random.Random(9)
        for _ in range(3000):
            start = [[i // ROWS, i % ROWS, dragon._coin(rng)] for i in rng.sample(range(CELLS), 6)]
            played, held, left = dragon.wake(start, rng), {(c, r): v for c, r, v in start}, BREATHS
            for breath in played["breaths"]:
                for c, r, v in breath["new"]:
                    self.assertNotIn((c, r), held)
                    held[c, r] = v
                left = BREATHS if breath["new"] else left - 1
                self.assertEqual(breath["left"], left)
                if breath["forge"]:
                    c, r, v = breath["forge"]
                    self.assertEqual(v, held[c, r] * 2)
                    held[c, r] = v
            self.assertEqual({(c, r): v for c, r, v in played["coins"]}, held)
            self.assertEqual(played["pay"], sum(held.values()) + (HOARD if len(held) == CELLS else 0))

    def test_spins(self):
        rng, n, lines, woke = random.Random(10), 60_000, 0.0, 0
        for _ in range(n):
            s = dragon.spin(rng)
            lines += s["pay"]
            woke += len(s["coins"]) >= WAKE
            self.assertEqual(len(s["coins"]), sum(reel.count(COIN) for reel in s["grid"]))
        o = dragon.odds()
        self.assertAlmostEqual(lines / n, o["lines"], delta=0.05)
        self.assertAlmostEqual(woke / n, o["wake"], delta=0.0015)


class Play(Casino):
    def test_lines_and_hoard_are_paid(self):
        coins = [[c, r, 2] for c in range(2) for r in range(3)]
        spin = {"stops": [0] * 5, "grid": [["ring"] * 3] * 5, "thrown": [], "lines": [], "coins": coins, "pay": 1.5}
        awake = {"breaths": [], "full": False, "coins": coins, "hoard": 0, "pay": 12}
        before = self.chips()
        with mock.patch.object(dragon, "spin", return_value=spin), mock.patch.object(dragon, "wake", return_value=awake):
            r = self.post("/api/play/dragon", bet=10)
        self.assertEqual((r["lines_paid"], r["payout"]), (15, 135))
        gained = sum(t["reward"] for t in r["events"]["trophies"]) + (r["events"]["level_up"] or {}).get("reward", 0)
        self.assertEqual(self.chips(), before - 10 + 135 + gained)

    def test_sleeping_dragon(self):
        spin = {"stops": [0] * 5, "grid": [["ring"] * 3] * 5, "thrown": [], "lines": [], "coins": [[0, 0, 50]] * 5, "pay": 0}
        with mock.patch.object(dragon, "spin", return_value=spin):
            r = self.post("/api/play/dragon", bet=10)
        self.assertIsNone(r["awake"]); self.assertEqual(r["payout"], 0)


if __name__ == "__main__":
    unittest.main()
