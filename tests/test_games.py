"""The odds: exact where they can be, simulated from a fixed seed where they can't."""
import random
import unittest

from app.games import GAMES, crash, geniesgold as gg, mines, plinko, wheel
from app.games.core import chips, expected
from app.games.flight import Flight


class Crash(unittest.TestCase):
    def test_every_target_returns_the_same(self):
        rng = random.Random(7)
        points = [crash.FLIGHT.draw(rng) for _ in range(400_000)]
        for target in (1.1, 1.5, 2, 5, 10):
            reached = sum(p >= target for p in points) / len(points)
            self.assertAlmostEqual(reached * target, crash.FLIGHT.edge, delta=0.02)
        self.assertGreaterEqual(min(points), 1.0)
        self.assertLessEqual(max(points), crash.FLIGHT.cap)

    def test_time_and_multiplier_agree(self):
        for m in (1.0, 1.37, 2.0, 9.99, 250.0):
            self.assertAlmostEqual(crash.FLIGHT.multiplier(crash.FLIGHT.seconds(m) + 1e-6), m, delta=0.011)


class Ramps(unittest.TestCase):
    """A flight with jumps in it is still fair at every target."""
    ramps = [[3.0, 1.5], [6.0, 2.0]]

    def test_reach(self):
        f = Flight()
        at, before, there = f.reach(2.0, self.ramps)           # 1.57 just before the jump, 2.35 after
        self.assertEqual(at, 3.0)
        self.assertAlmostEqual(there / before, 1.5)
        for target in (1.2, 1.5, 2.6, 3.0, 9.0):
            at, _, there = f.reach(target, self.ramps)
            self.assertAlmostEqual(f.raw(at + 1e-9, self.ramps), there, places=5)

    def test_auto_returns_the_same_everywhere(self):
        f, rng, n = Flight(), random.Random(3), 200_000
        points = [f.draw(rng) for _ in range(n)]
        for auto in (1.3, 2.0, 2.6, 4.0, 8.0):
            paid = 0.0
            for p in points:
                how = f.finish({"point": p, "ramps": self.ramps, "auto": auto})
                paid += how.get("pay", 0)
            self.assertAlmostEqual(paid / n, f.edge, delta=0.03)


class Registry(unittest.TestCase):
    def test_every_game_is_complete(self):
        trophies = [t.id for game in GAMES.values() for t in game.trophies]
        quests = [q.id for game in GAMES.values() for q in game.quests]
        self.assertEqual(len(trophies), len(set(trophies)))
        self.assertEqual(len(quests), len(set(quests)))
        for game in GAMES.values():
            self.assertEqual(len(game.colors), 5)
            self.assertTrue(game.trophies and game.quests and game.actions, game.id)


class Mines(unittest.TestCase):
    def test_every_step_returns_the_same(self):
        for bombs in range(1, 25):
            for gems in range(1, 26 - bombs):
                expected = mines.chance(bombs, gems) * mines.multiplier(bombs, gems)
                self.assertLessEqual(expected, mines.RETURN + 1e-9)
                self.assertGreater(expected, mines.RETURN - 0.012)

    def test_board(self):
        board = mines.board(8, random.Random(1))
        self.assertEqual(len(set(board)), 8)
        self.assertTrue(all(0 <= t < 25 for t in board))


class Plinko(unittest.TestCase):
    def test_returns(self):
        odds = plinko.odds()
        self.assertAlmostEqual(sum(odds), 1)
        for table in plinko.TABLES.values():
            self.assertEqual(table, table[::-1])
            self.assertTrue(0.95 < expected(table, odds) < 0.99)

    def test_drop_lands_where_its_path_goes(self):
        rng = random.Random(3)
        for risk, table in plinko.TABLES.items():
            for _ in range(500):
                d = plinko.drop(risk, rng)
                self.assertEqual(d["slot"], sum(d["path"]))
                self.assertEqual(d["pay"], table[d["slot"]])


class Wheel(unittest.TestCase):
    def test_returns(self):
        for segments in wheel.WHEELS.values():
            self.assertEqual(len(segments), 20)
            self.assertTrue(0.94 < expected(segments) < 0.98)

    def test_pay_is_the_segment_it_stops_on(self):
        rng = random.Random(4)
        for name, segments in wheel.WHEELS.items():
            for _ in range(300):
                s = wheel.spin(name, rng)
                self.assertEqual(s["pay"], segments[s["segment"]])
                self.assertTrue(0 < s["rest"] < 1)


class GeniesGold(unittest.TestCase):
    def test_lines(self):
        grid = [["club", "lamp", "heart"], ["club", "wild", "heart"], ["spade", "lamp", "scatter"],
                ["idol", "wild", "heart"], ["idol", "lamp", "heart"]]
        wins = {w["line"]: w for w in gg.line_wins(grid)}
        self.assertEqual((wins[0]["symbol"], wins[0]["count"], wins[0]["pay"]), ("lamp", 5, 200))
        self.assertNotIn(1, wins)                      # two clubs then a spade
        self.assertNotIn(2, wins)                      # a scatter breaks the hearts

    def test_line_return_matches_simulation(self):
        rng, n = random.Random(11), 300_000
        seen = sum(gg.spin_reels(rng, 0)["pay"] for _ in range(n)) / n
        self.assertAlmostEqual(seen, gg.line_return(), delta=0.03)

    def test_window_comes_from_the_strips(self):
        s = gg.spin_reels(random.Random(2), 0)
        for strip, stop, column in zip(gg.STRIPS, s["stops"], s["grid"]):
            self.assertEqual(column, [strip[(stop + r) % len(strip)] for r in range(3)])

    def test_blessing_only_adds_wilds(self):
        rng = random.Random(5)
        for _ in range(500):
            s = gg.spin_reels(rng, 1)
            before = gg.window(s["stops"])
            self.assertIn(len(s["wilds"]), gg.BLESSING_WILDS)
            for c, r in s["wilds"]:
                self.assertEqual(s["grid"][c][r], gg.WILD)
                self.assertNotIn(before[c][r], (gg.WILD, gg.SCATTER))
                self.assertNotEqual(c, 0)
            plain = sum(w["pay"] for w in gg.line_wins(before))
            self.assertGreaterEqual(s["pay"] + 1e-9, plain)

    def test_the_three_wishes_are_worth_the_same(self):
        rng, n = random.Random(8), 12_000
        worth = {w: sum(gg.wish_play(w, 3, rng)["pay"] for _ in range(n)) / n for w in gg.WISHES}
        middle = sum(worth.values()) / 3
        for value in worth.values():
            self.assertAlmostEqual(value / middle, 1, delta=0.06)

    def test_whole_game_return(self):
        rng, n = random.Random(21), 200_000
        blessed = sum(gg.spin_reels(rng, 1)["pay"] for _ in range(n)) / n
        wish = {k: sum(gg.wish_play("plenty", k, rng)["pay"] for _ in range(3000)) / 3000 for k in (3, 4, 5)}
        free = sum(gg.scatter_odds().get(k, 0) * v for k, v in wish.items())
        for chance, cost in ((gg.BLESSING_CHANCE, 1), (gg.POWER_BLESSING_CHANCE, gg.POWER_COST)):
            total = (gg.line_return() * (1 - chance) + blessed * chance + free) / cost
            self.assertTrue(0.92 < total < 0.98, total)

    def test_jackpot_odds(self):
        tiers = {"grand": {"base_odds": 1000, "min_bet": 50}, "major": {"base_odds": 1e9, "min_bet": 5},
                 "minor": {"base_odds": 1e9, "min_bet": 5}, "mini": {"base_odds": 10, "min_bet": 5}}
        rng = random.Random(9)
        draws = [gg.jackpot_draw(tiers, 10, False, rng) for _ in range(50_000)]
        self.assertNotIn("grand", draws)               # below its minimum bet
        self.assertAlmostEqual(draws.count("mini") / 50_000, 0.1, delta=0.01)
        power = [gg.jackpot_draw(tiers, 10, True, rng) for _ in range(50_000)]
        self.assertAlmostEqual(power.count("mini") / 50_000, 0.2, delta=0.01)


class Chips(unittest.TestCase):
    def test_rounds_to_nearest(self):
        self.assertEqual([chips(5, 0.5), chips(10, 1.07), chips(10, 1.04), chips(5, 1.5)], [3, 11, 10, 8])


if __name__ == "__main__":
    unittest.main()
