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
