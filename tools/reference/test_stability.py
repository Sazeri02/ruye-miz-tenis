import unittest

from stability import strokes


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

    def test_pair(self):
        self.assertIsNone(strokes(rally((0, 1), (0, 1))))
        point = rally((0, 1), (0, 0))
        point["events"][1]["tick"] = 6
        self.assertIsNone(strokes(point))
