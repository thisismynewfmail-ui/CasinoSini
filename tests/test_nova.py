"""Nova Drop: the published board is the board that's played, and its return is exact."""
import random
import unittest

from app.games import nova
from app.games.core import chips


def walk(board, comet, row=0, star=0):
    """Follow a drawn comet and check each split happens on a nova and nowhere else."""
    novas = {tuple(s) for s in nova.BOARDS[board]["novas"]}
    for turn in comet["path"]:
        assert (row, star) not in novas
        row, star = row + 1, star + turn
    if "well" in comet:
        assert row == nova.ROWS and star == comet["well"]
        return 1
    assert (row, star) in novas
    left, right = comet["split"]
    return walk(board, left, row + 1, star) + walk(board, right, row + 1, star + 1)


class Nova(unittest.TestCase):
    def test_returns(self):
        for board in nova.BOARDS:
            self.assertTrue(0.96 <= nova.returns(board) <= 0.97, (board, nova.returns(board)))

    def test_odds_add_up(self):
        for board in nova.BOARDS:
            odds = nova.shower_odds(board)
            self.assertAlmostEqual(sum(odds.values()), 1)
            # the average shower counted two ways
            self.assertAlmostEqual(sum(n * p for n, p in odds.items()), sum(nova.well_rate(board)))

    def test_boards_are_mirrored(self):
        for board in nova.BOARDS.values():
            stars = {tuple(s) for s in board["novas"]}
            self.assertEqual(stars, {(r, r - k) for r, k in stars})
            self.assertEqual(board["wells"], board["wells"][::-1])

    def test_drawn_trees_follow_the_board(self):
        rng = random.Random(7)
        for name, board in nova.BOARDS.items():
            most = max(nova.shower_odds(name))
            for _ in range(3000):
                r = nova.drop(name, rng)
                self.assertEqual(walk(name, r["comet"]), r["comets"])
                self.assertLessEqual(r["comets"], most)
                paid = sum(board["wells"][w] for w in nova.landings(r["comet"])) + nova.shower(name, r["comets"])
                self.assertAlmostEqual(r["pay"], paid, places=4)

    def test_play_matches_the_exact_return(self):
        rng, n = random.Random(11), 90_000
        for name, slack in (("quiet", 0.02), ("bright", 0.045), ("supernova", 0.05)):
            total = sum(nova.drop(name, rng)["pay"] for _ in range(n)) / n
            self.assertAlmostEqual(total, nova.returns(name), delta=slack)

    def test_shower_prize_is_the_highest_reached(self):
        self.assertEqual(nova.shower("bright", 5), 0)
        self.assertEqual(nova.shower("bright", 9), 1)
        self.assertEqual(nova.shower("bright", 16), 100)
        self.assertEqual(chips(10, 0.35), 3)


if __name__ == "__main__":
    unittest.main()
