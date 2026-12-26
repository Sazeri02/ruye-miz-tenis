import csv
import json
import tempfile
import unittest
from pathlib import Path

from compare import compare, paired
from test_reference import run_cli


class ExchangeTest(unittest.TestCase):
    def test_aligned(self):
        a = self.trace([(1, 10, 1), (1, 200, 0), (1, 363, 1), (1, 464, 0), (1, 579, 1)])
        data = json.loads(run_cli("compare.py", "--fits", a))
        self.assertEqual(len(data["aligned"]), 1)
        fit = data["aligned"][0]
        self.assertEqual(fit["ticks"], [200, 363, 464, 579])
        self.assertEqual(fit["first_side"], 0)
        lo, hi = fit["origin_ticks"]
        for origin in [lo, hi]:
            for t, (first, last) in zip(
                fit["ticks"], [(12, 14), (29, 31), (39, 42), (51, 54)], strict=True
            ):
                self.assertTrue(first - 1e-8 <= (t - origin) * 25 / 240 <= last + 1e-8)
        self.assertNotIn("aligned", compare([a]))

    def test_pairs(self):
        a = self.trace([(1, 10, 0), (1, 110, 1), (1, 200, 0), (1, 310, 1), (1, 410, 0)])
        b = self.trace([(1, 10, 0), (1, 110, 1), (1, 205, 0), (1, 310, 1), (1, 410, 0)])
        c = self.trace([(1, 10, 0)], seed=2)
        data = json.loads(run_cli("compare.py", "--baseline", a, c, "--", c, b))
        self.assertEqual((data["pairs"], data["eligible"]), (2, 1))
        self.assertEqual(data["x"]["unchanged"], 1)
        self.assertEqual(data["z"]["decreased"], 1)
        self.assertEqual(data["z"]["median_range_delta_m_p05_p50_p95"][1], -0.2)
        with self.assertRaises(ValueError):
            paired([a], [c])

    def trace(self, rows, seed=1):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        path = Path(tmp.name) / "match.csv"
        with path.open("w") as stream:
            writer = csv.writer(stream)
            writer.writerow(
                [
                    "seed",
                    "level",
                    "serve_tick",
                    "hit_tick",
                    "side",
                    "speed_m_s",
                    "x0",
                    "z0",
                    "x1",
                    "z1",
                ]
                + [
                    key + suffix
                    for key in ("x0", "z0", "x1", "z1")
                    for suffix in ("_min", "_max")
                ]
            )
            for serve, tick, side in rows:
                writer.writerow(
                    [
                        seed,
                        2,
                        serve,
                        tick,
                        side,
                        8,
                        0,
                        1.9,
                        0,
                        -1.9,
                        0,
                        0,
                        1.9,
                        2.6 if tick == 200 else 2,
                        0,
                        0,
                        -2.3,
                        -1.8,
                    ]
                )
        return path

    def test_gaps(self):
        path = self.trace(
            [
                (1, 10, 0),
                (1, 200, 1),
                (1, 310, 0),
                (1, 410, 1),
                (900, 950, 1),
                (900, 1100, 0),
            ]
        )
        path2 = self.trace([(1, 5, 1), (1, 220, 0), (1, 340, 1)], seed=2)
        out = json.loads(run_cli("compare.py", path, path2))
        self.assertEqual(out["contacts"], 9)
        self.assertEqual(out["alternating_gaps"], 3)
        self.assertEqual(out["gap_ticks_p05_p50_p95"], [101, 110, 119])

    def test_joint_bounds(self):
        from compare import live_bounds, minimum_slack

        self.assertEqual(minimum_slack(live_bounds(), [200, 363, 464, 579]), 0)
        # Gaps 145,77,87 fit independently, but the combined span is too short.
        self.assertAlmostEqual(
            minimum_slack(live_bounds(), [100, 245, 322, 409]), 96.25
        )
        path = self.trace(
            [
                (1, 10, 1),
                (1, 200, 0),
                (1, 363, 1),
                (1, 464, 0),
                (1, 579, 1),
                (1, 680, 0),
            ]
        )
        out = compare([path])
        self.assertEqual(out["windows"], 2)
        self.assertEqual(out["shared_offset_matches"], 1)

    def test_one_window_per_rally(self):
        path = self.trace(
            [(1, t, i % 2) for i, t in enumerate(range(10, 90, 10))]
            + [(200, t, i % 2) for i, t in enumerate(range(210, 260, 10))]
        )
        out = json.loads(run_cli("compare.py", "--opening", path))
        self.assertEqual(out["contacts"], 13)
        self.assertEqual(out["windows"], 2)
        self.assertEqual(out["alternating_gaps"], 6)
        self.assertEqual(compare([path])["windows"], 5)

    def test_between_hits(self):
        sample = self.trace(
            [(1, 10, 1), (1, 200, 0), (1, 363, 1), (1, 464, 0), (1, 579, 1)]
        )
        movement = compare([sample])["root_excursion_m_p05_p50_p95"]
        self.assertEqual(movement["z0"], [0.1, 0.1, 0.1])
        self.assertEqual(movement["z1"], [0.5, 0.5, 0.5])
        self.assertEqual(movement["x0"], [0, 0, 0])

    def test_equal_match_weight(self):
        long_match = self.trace(
            [(1, t, i % 2) for i, t in enumerate(range(10, 90, 10))]
        )
        short_match = self.trace(
            [(2, 10, 1), (2, 120, 0), (2, 200, 1), (2, 300, 0), (2, 400, 1)], seed=3
        )
        no_window = self.trace([(2, 20, 1)], seed=4)
        estimates = compare([long_match, short_match, no_window])
        self.assertEqual(estimates["matches_with_windows"], 2)
        self.assertEqual(estimates["windows"], 5)
        movement = estimates["larger_excursion_per_window_m"]["z"]
        self.assertEqual(movement["match_median_p05_p50_p95"][1], 0.6)
        self.assertEqual(movement["match_max_p05_p50_p95"][1], 0.6)

    def test_repeated_event_at_edge_of_window(self):
        sample = self.trace(
            [
                (29, 124, 0),
                (29, 335, 1),
                (29, 439, 0),
                (29, 550, 1),
                (29, 642, 0),
                (29, 643, 0),
            ]
        )
        result = compare([sample])
        self.assertEqual(result["contacts"], 6)
        self.assertEqual(result["same_side_pairs"], 1)
        self.assertEqual(result["alternating_gaps"], 2)
        self.assertEqual(result["windows"], 0)

    def test_match_identity(self):
        p = self.trace([(2, 10, 0), (2, 200, 1), (2, 363, 0), (2, 464, 1), (2, 579, 0)])
        q = self.trace([(1, 2, 0)], seed=2)
        out = compare([p, q])
        self.assertEqual(out["matches"], 2)
        self.assertEqual(out["matches_with_windows"], 1)
        self.assertEqual(out["matches_with_fit"], 1)
        with self.assertRaisesRegex(ValueError, "Duplicate"):
            compare([p, q, p])

    def test_multiple_native_impulses(self):
        path = self.trace([(1, 20, 0), (1, 150, 1), (1, 150, 1), (1, 300, 0)])
        with self.assertRaisesRegex(ValueError, "same-tick"):
            compare([path])
        rows = list(csv.reader(path.read_text().splitlines()))
        second = rows[3]
        second[5] = "12"
        second[10:] = [v for x in second[6:10] for v in (x, x)]

        def replay():
            with path.open("w") as stream:
                csv.writer(stream).writerows(rows)
            return compare([path])

        report = replay()
        self.assertEqual(report["same_tick_pairs"], 1)
        self.assertEqual(report["contacts"], 4)
        self.assertEqual(report["alternating_gaps"], 0)
        for field, value in [(4, "0"), (5, "8"), (13, "2")]:
            original = second[field]
            second[field] = value
            with self.assertRaisesRegex(ValueError, "same-tick"):
                replay()
            second[field] = original

    def test_bad_order(self):
        for rows in [[(2, 8, 1), (2, 7, 0)], [(2, 8, 1), (5, 10, 0)], []]:
            with self.assertRaises(ValueError):
                compare([self.trace(rows)])


if __name__ == "__main__":
    unittest.main()
