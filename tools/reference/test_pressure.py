import json
import unittest

from pressure import counts, pressure


def match():
    row = {"seed": 1, "ticks": 0, "result": [], "games": [3, 0]}
    for winner in [None, *([0, 1] * 10), 0, 0, *([0] * 22)]:
        start = row["ticks"] + 1
        row["ticks"] += 5
        row["result"].append(
            {
                "start": start,
                "decision": row["ticks"],
                "winner": winner,
                "events": [{"kind": 1, "tick": start + 2}],
            }
        )
    return row


class Pressure(unittest.TestCase):
    def test_includes_let_deuce_and_final(self):
        data = match()
        packets = list(counts(data))
        self.assertEqual(packets[:3], [(1, 0, 1, 0), (3, 1, 0, 0), (5, 0, 0, 1)])
        self.assertEqual([n for _, _, _, n in packets if n > 1], [2, 2, 3])

    def test_mismatched_award(self):
        data = match()
        data["slots"] = [list(row) for row in counts(data)]
        expected = len(data["slots"])
        self.assertEqual(pressure([json.dumps(data)])["verified_packets"], expected)
        data["slots"][-1][3] -= 1
        with self.assertRaisesRegex(ValueError, "Release packet mismatch"):
            pressure([json.dumps(data)])

    def test_full_packet_and_risk(self):
        data = match()
        final = data["result"][-1]
        final["events"] = [{"tick": data["ticks"], "kind": 0}] * 13
        record = pressure([json.dumps(data)])
        self.assertEqual(record["maximum"], 16)
        self.assertFalse(record["fewer_than_three_free"])
        final["events"].append(final["events"][0])
        record = pressure([json.dumps(data)])
        self.assertEqual(record["maximum"], 17)
        self.assertEqual(len(record["fewer_than_three_free"]), 1)

    def test_reject_partial_and_duplicate(self):
        data = match()
        with self.assertRaises(ValueError):
            pressure([json.dumps(data)] * 2)
        data["result"].pop()
        with self.assertRaises(ValueError):
            pressure([json.dumps(data)])


if __name__ == "__main__":
    unittest.main()
