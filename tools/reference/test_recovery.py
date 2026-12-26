"""Private files are unnecessary for testing presentation timing."""

import json
import tempfile
import unittest
from pathlib import Path

from recovery import presentations
from test_reference import run_cli


def frame(t, presented, stage="ready"):
    return {
        "tick": t,
        "previousPresentation": presented,
        "players": [{"stage": stage}, {"stage": "ready"}],
    }


class RecoveryTest(unittest.TestCase):
    def test_shown(self):
        frames = [frame(0, -1), frame(4, 0), frame(8, 0), frame(12, 8)]
        self.assertEqual(presentations(frames), [frames[0], frames[2]])
        for invalid in (frame(16, 12.0), frame(16, 4), frame(16, 11), frame(12, 8)):
            with self.assertRaises(ValueError):
                presentations([*frames, invalid])

    def test_unshown_contact(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "trace.json"
            trace = {
                "frames": [
                    frame(0, -1),
                    frame(4, 0, "contact"),
                    frame(8, 0, "follow-through"),
                    frame(12, 8),
                ],
                "events": [
                    {"tick": 1, "side": 0, "kind": "serve"},
                    {"tick": 4, "side": 0, "kind": "paddle"},
                ],
            }
            path.write_text(json.dumps(trace))
            data = json.loads(run_cli("recovery.py", path))
            self.assertEqual(data["confirmed_presentations"], 2)
            self.assertEqual(data["contacts"][0]["first_shown_delay_ticks"], 4)
            self.assertEqual(data["contacts"][0]["first_stage"], "follow-through")
            self.assertFalse(data["post_service_gap_ticks"])
