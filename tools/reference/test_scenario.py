"""Independent numerical checks for the studio's reported scenario."""

import json
import unittest

from scenario import OBSERVATIONS, audit
from test_reference import run_cli


class ScenarioTest(unittest.TestCase):
    def test_magnitudes(self):
        report = json.loads(run_cli("scenario.py"))["author_annotation"]
        self.assertAlmostEqual(report["incoming"]["spin_rad_s"], 377.514717, places=5)
        self.assertAlmostEqual(report["outgoing"]["spin_rad_s"], 674.081064, places=5)
        self.assertAlmostEqual(report["outgoing"]["equator_m_s"], 13.481621, places=5)
        self.assertAlmostEqual(report["incoming"]["spin_parameter"], 1.45198, places=5)
        self.assertNotIn("spin_axis", report["incoming"])
        data = json.loads(OBSERVATIONS.read_text())
        data["counter_loop"]["angle_convention"] = "unknown assumption"
        with self.assertRaisesRegex(ValueError, "conventions"):
            audit(data)

    def test_subtick(self):
        s = json.loads(run_cli("scenario.py"))["sampling"]
        self.assertAlmostEqual(s["outgoing"]["mm_per_tick"], 72.208333, places=5)
        self.assertAlmostEqual(s["incoming"]["deg_per_tick"], 90.125)
        self.assertAlmostEqual(s["outgoing"]["deg_per_marked_capture_sample"], 25.748)
        test = s["hypothetical_plane_test"]
        d = test["start_separation_m"]
        self.assertGreater(d, 0.02)
        self.assertLess(test["unconstrained_end_separation_m"], -0.02)
        t = test["first_touch_s"]
        self.assertTrue(0 < t < 1 / 240)
        self.assertAlmostEqual(d - 5.2 * t - 14.2 * t, 0.02)
        self.assertGreater(d - 19.4 * (t - 0.000001), 0.02)

    def test_live_windows(self):
        a, b, c = json.loads(run_cli("scenario.py"))["windows"]
        values = a["alternate_stroke_intervals"]
        self.assertEqual(
            [r["seconds"] for r in values], [[0.6, 0.76], [0.32, 0.52], [0.36, 0.6]]
        )
        self.assertEqual(
            [r["ticks"] for r in values], [[144, 183], [76, 125], [86, 144]]
        )
        self.assertNotIn("alternate_stroke_intervals", b)
        self.assertNotIn("alternate_stroke_intervals", c)
        data = json.loads(OBSERVATIONS.read_text())
        data["review_windows"][0]["mode"] = "replay"
        with self.assertRaisesRegex(ValueError, "live"):
            audit(data)
        data["review_windows"][0]["frames"] -= 1
        with self.assertRaisesRegex(ValueError, "inclusive"):
            audit(data)

    def test_broadside(self):
        import subprocess
        from pathlib import Path

        out = json.loads(
            subprocess.check_output(["node", Path(__file__).with_name("broadside.mjs")])
        )
        self.assertEqual([r["vertical_fov_deg"] for r in out], [15, 22, 30])
        self.assertGreater(out[0]["position_m"][0] - out[-1]["position_m"][0], 8)
        for row in out:
            self.assertAlmostEqual(row["width_fraction"], 0.315)
            self.assertAlmostEqual(row["center_u"], 0.5)
            self.assertAlmostEqual(row["top_v"], 0.53)
            self.assertAlmostEqual(row["bottom_v"], 0.67)
            self.assertTrue(0.25 <= row["proxy_height_fraction"] <= 0.30)
            for landmark in ("proxy_head_uv", "proxy_foot_uv"):
                self.assertTrue(all(0.1 < x < 0.9 for x in row[landmark]))

    def test_metadata(self):
        report = json.loads(run_cli("scenario.py"))
        residuals = [row["duration_residual_ms"] for row in report["cadence"]]
        self.assertEqual(residuals, [0, 0, 0.276944, 3.333333])
        data = json.loads(OBSERVATIONS.read_text())
        self.assertEqual(sum(row["frames"] for row in data["sources"]), 132860)
        data["sources"][2]["encoded_fps"] = 1500
        with self.assertRaisesRegex(ValueError, "duration"):
            audit(data)


if __name__ == "__main__":
    unittest.main()
