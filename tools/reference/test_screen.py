"""Generated color regions exercise raster analysis. No captures in the checkout."""

import json
import tempfile
import unittest
from pathlib import Path

import cv2
import numpy as np
from screen import measure
from test_reference import run_cli


def pattern():
    image = np.zeros((360, 640, 3), dtype=np.uint8)
    blue = (170, 99, 23)
    cv2.fillConvexPoly(
        image, np.int32([[220, 240], [420, 240], [410, 191], [230, 191]]), blue
    )
    image[215:217] = 220
    image[:, 319:322] = 0
    image[310:350, 20:170] = blue
    return image


class ScreenTest(unittest.TestCase):
    def test_outer_edge(self):
        im = pattern()
        edge = np.int32([[220, 240], [420, 240], [410, 191], [230, 191]])
        cv2.polylines(im, [edge], True, (240, 240, 240), 3)
        im[243:251, 253:258] = (170, 99, 23)
        out = measure(im)
        self.assertAlmostEqual(out["bottom"], 243 / 360, delta=1 / 360)
        self.assertAlmostEqual(out["width"], 205 / 640, delta=2 / 640)

    def test_reject_flat_or_inverted(self):
        im = np.zeros_like(pattern())
        im[190:240, 220:420] = (170, 99, 23)
        self.assertEqual(measure(im)["status"], "missing")
        inverted = np.zeros_like(im)
        inverted[191:241] = pattern()[191:241][::-1]
        self.assertEqual(measure(inverted)["status"], "missing")
        for scale in [0.75, 1.0, 1.5, 2.0]:
            row = measure(cv2.resize(pattern(), None, fx=scale, fy=scale))
            self.assertAlmostEqual(row["width"], 201 / 640, delta=2 / (640 * scale))
            self.assertAlmostEqual(row["far_width"], 181 / 640, delta=2 / (640 * scale))

    def test_entry(self):
        with tempfile.TemporaryDirectory() as tmp:
            file = Path(tmp) / "local-only.png"
            cv2.imwrite(str(file), pattern())
            text = run_cli("screen.py", file)
        self.assertNotIn("local-only", text)
        row = json.loads(text)[0]
        self.assertEqual(row["status"], "candidate")
        self.assertAlmostEqual(row["width"], 201 / 640, delta=1 / 640)
        self.assertEqual(
            measure(np.zeros((360, 640, 3), dtype=np.uint8))["status"], "missing"
        )
        self.assertEqual(
            measure(pattern().transpose(1, 0, 2))["status"], "other_aspect"
        )


if __name__ == "__main__":
    unittest.main()
