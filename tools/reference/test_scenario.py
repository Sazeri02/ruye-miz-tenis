"""Independent numerical checks for the studio's reported scenario."""

import json
import unittest

from scenario import OBSERVATIONS, audit
from test_reference import run_cli


class ScenarioTest(unittest.TestCase):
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
