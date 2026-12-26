import json
import tempfile
import unittest
from pathlib import Path

from control_report import breakdown
from stability import matched, strokes


def rally(*events):
    return {
        "start": 5,
        "decision": 20,
        "server": 1,
        "events": [
            {"kind": kind, "side": side, "tick": 6 + i}
            for i, (kind, side) in enumerate(events)
        ],
    }


class Stability(unittest.TestCase):
    def test_net_does_not_imply_a_lost_point(self):
        served = ((0, 1), (1, 1), (1, 0), (0, 0))
        self.assertEqual(
            strokes(rally(*served, (2, 0), (1, 1), (3, 1))),
            ["continued", "unreturned"],
        )
        self.assertEqual(
            strokes(rally(*served, (2, 0), (1, 0)))[-1], "net_without_landing"
        )
        self.assertEqual(strokes(rally(*served, (1, 0)))[-1], "own_half")
        self.assertEqual(strokes(rally(*served, (3, 0)))[-1], "floor")
        self.assertEqual(strokes(rally(*served))[-1], "terminal_blade")

    def test_bad_order_and_server(self):
        with self.assertRaises(ValueError):
            strokes(rally((0, 0)))
        broken = rally((0, 1), (1, 1))
        broken["events"][1]["tick"] = 5
        with self.assertRaises(ValueError):
            strokes(broken)

    def test_touch_before_bounce(self):
        point = rally((0, 1), (1, 1), (1, 0), (0, 0), (0, 1))
        with self.assertRaises(ValueError):
            strokes(point)
        point["decision"] = 10
        self.assertEqual(strokes(point), ["continued", "blade_before_bounce"])
        with self.assertRaises(ValueError):
            strokes(rally((0, 1), (1, 0), (0, 0)))

    def test_second_bounce_and_blade_in_one_tick(self):
        point = rally((0, 1), (1, 1), (1, 0), (0, 0), (1, 1), (1, 1), (0, 1))
        point["events"][-1]["tick"] = point["decision"] = 11
        self.assertEqual(strokes(point), ["continued", "late_blade"])

    def test_common_matches_only(self):
        with tempfile.TemporaryDirectory() as tmp:

            def source(name, seeds):
                target = Path(tmp) / name
                game = {**rally((0, 1)), "winner": 0}
                target.write_text(
                    "\n".join(
                        json.dumps({"seed": n, "level": 1, "result": [game]})
                        for n in seeds
                    )
                )
                return target

            a = source("a", [1, 2])
            b = source("b", [2, 3])
            result = matched([a, b])
            self.assertEqual(result["omitted"], [(1, 1), (3, 1)])
            self.assertEqual([r["points"] for r in result["builds"]], [1, 1])
            for invalid in [[1, 1], [5]]:
                with self.assertRaises(ValueError):
                    matched([a, source("bad", invalid)])

    def test_paired_control_patterns(self):
        serve = {**rally((0, 1), (1, 1), (1, 0)), "winner": 1}
        near = {**rally((0, 0), (1, 0), (1, 1), (0, 1)), "winner": 0, "server": 0}
        data = [
            json.dumps(
                {
                    "seed": i,
                    "profile": i // 2,
                    "games": [3, 0],
                    "result": [serve, near, {**serve, "winner": None}],
                }
            )
            for i in range(8)
        ]
        for profile in breakdown(data):
            self.assertEqual((profile["serve"], profile["receive"]), (2, 2))
            self.assertEqual((profile["serve_won"], profile["receive_won"]), (2, 0))
            self.assertEqual(
                (profile["serve_second"], profile["receive_second"]), (2, 0)
            )
            self.assertEqual(profile["serve_stop_2_terminal_blade"], 2)
        for invalid in [data[1:], data[:-1], data[::-1]]:
            with self.assertRaises(ValueError):
                breakdown(invalid)

    def test_pair(self):
        self.assertIsNone(strokes(rally((0, 1), (0, 1))))
        point = rally((0, 1), (0, 0))
        point["events"][1]["tick"] = 6
        self.assertIsNone(strokes(point))
