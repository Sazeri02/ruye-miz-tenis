"""Private files are unnecessary for testing presentation timing."""

import json
import tempfile
import unittest
from pathlib import Path

from recovery import footwork, motion, phases, presentations, summarize
from test_reference import run_cli


def frame(t, presented, stage="ready"):
    return {
        "tick": t,
        "previousPresentation": presented,
        "players": [{"stage": stage}, {"stage": "ready"}],
    }


class RecoveryTest(unittest.TestCase):
    def test_foot_motion(self):
        samples = []
        for step, swing in enumerate((False, False, True, True, False)):
            f = frame(step + 1, step)
            f["players"][0].update(
                root=[step * 0.1, 0, 2],
                hipHeight=0.78,
                feet=[[step * 0.002, 0, 0], [0, 0, 0]],
                swinging=[swing, True],
            )
            samples.append(f)
        data = footwork(samples, 0)
        self.assertEqual(data["root_range_xz_m"], [0.4, 0])
        self.assertEqual(data["both_swing_samples"], 2)
        self.assertEqual(data["feet"][0]["plant_intervals"], 1)
        self.assertEqual(data["feet"][0]["plant_max_delta_mm"], 2)
        self.assertIsNone(data["feet"][1]["plant_max_delta_mm"])
        self.assertIsNone(data["both_ankles_raised_over_5mm_samples"])

    def test_ankle_clearance_and_order(self):
        samples = []
        for i, lift in enumerate([0, 0.004, 0.025, 0]):
            f = frame(i + 1, i)
            x = -0.3 if i == 2 else 0.3
            f["players"][1].update(
                root=[0, 0, -2],
                hipHeight=0.78,
                feet=[[x, 0.08 + lift, 0], [-x, 0.09 + lift, 0]],
                swinging=[lift > 0, lift > 0],
            )
            samples.append(f)
        data = footwork(samples, 1)
        self.assertEqual(data["signed_stance_min_max_m"], [-0.6, 0.6])
        self.assertEqual(data["both_swing_samples"], 2)
        self.assertEqual(data["both_ankles_raised_over_5mm_samples"], 1)

    def test_accidental_adjacent_contacts(self):
        hits = [
            {"tick": t, "kind": "paddle", "side": side}
            for t, side in [(124, 0), (335, 1), (439, 0), (550, 1), (642, 0), (643, 0)]
        ]
        trace = {
            "frames": [frame(0, -1), frame(645, 0), frame(650, 645)],
            "events": [{"tick": 29, "kind": "serve", "side": 0}, *hits],
        }
        data = summarize(trace)
        self.assertEqual(data["same_side_pairs"], [[642, 643]])
        self.assertEqual(data["post_service_gap_ticks"], [104, 111])
        self.assertFalse(data["window_expansion_ms"])
        self.assertEqual(len(data["contacts"]), 6)
        self.assertEqual(sum(h["ambiguous_stroke"] for h in data["contacts"]), 2)
        hits[-1]["tick"] = 642
        with self.assertRaises(ValueError):
            summarize(trace)

    def test_world_speeds(self):
        frames = [frame(0, -1), frame(6, 0), frame(11, 6), frame(40, 11)]
        for f in frames:
            d = f["tick"] / 240
            f["players"][0].update(
                blade=[3 * d, 4 * d, 0],
                hand=[0, 2 * d, 0],
                elbow=[0, 0, d],
                hipHeight=0.8 - d,
                gripError=d / 100,
                feet=[[0, 0, 0], [0, d, 0]],
            )
        m = motion(frames, 7, 0)
        self.assertEqual(m["span_ticks"], [0, 11])
        self.assertAlmostEqual(m["blade_max_interval_m_s"], 5)
        self.assertAlmostEqual(m["hand_max_interval_m_s"], 2)
        self.assertAlmostEqual(m["elbow_max_interval_m_s"], 1)
        self.assertAlmostEqual(m["foot_path_mm"][1], 11000 / 240)
        self.assertAlmostEqual(m["max_grip_error_mm"], 110 / 240)
        self.assertIsNone(motion(frames, 40, 0))

    def test_cue_correction(self):
        frames = [
            frame(22, -1, "follow-through"),
            frame(32, 22, "contact"),
            frame(36, 32, "follow-through"),
            frame(41, 32, "contact"),
            frame(48, 41, "follow-through"),
        ]
        result = phases(frames, 38, 0)
        self.assertTrue(result["reversal_detected"])
        self.assertEqual(result["early_finish_tick"], 36)
        self.assertEqual(result["contact_tick"], 41)
        self.assertFalse(phases(frames, 38, 1)["reversal_detected"])
        self.assertFalse(phases(presentations(frames), 38, 0)["reversal_detected"])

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
