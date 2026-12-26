"""Generated color regions exercise raster analysis. No captures in the checkout."""

import json
import tempfile
import unittest
from pathlib import Path

import cv2
import numpy as np
from screen import floor_wedge, measure, sequence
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
    def test_off_axis_sideline(self):
        im = np.zeros_like(pattern())

        def draw(offset):
            im.fill(0)
            corners = [[220, 240], [420, 244], [415, 194], [220 + offset, 190]]
            cv2.fillConvexPoly(im, np.int32(corners), (170, 99, 23))
            return measure(im)

        self.assertAlmostEqual(draw(14)["width"], 201 / 640, delta=2 / 640)
        self.assertEqual(draw(27)["status"], "missing")

    def test_floor_wedge(self):
        im = pattern()
        self.assertFalse(floor_wedge(im))
        navy = (43, 23, 5)
        im[125:230, 485:630] = navy
        self.assertFalse(floor_wedge(im))
        cv2.fillConvexPoly(im, np.int32([[50, 94], [630, 94], [630, 343]]), navy)
        for scale in [1, 1.5, 2]:
            enlarged = cv2.resize(im, None, fx=scale, fy=scale)
            self.assertTrue(floor_wedge(enlarged))

    def test_sequence_uses_presented_interval(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            manifest = root / "frames.json"
            frames = [
                {"name": "frame-02.png", "step": 2, "tick": 28, "presented": 28},
                {"name": "frame-18.png", "step": 18, "tick": 259, "presented": 244},
            ]
            manifest.write_text(json.dumps(frames))
            cv2.imwrite(str(root / frames[0]["name"]), pattern())
            reduced = np.zeros_like(pattern())
            reduced[50:320, 80:560] = cv2.resize(pattern(), (480, 270))
            cv2.imwrite(str(root / frames[1]["name"]), reduced)
            result = json.loads(run_cli("screen.py", "--sequence", manifest))
            self.assertEqual(result["status"], "measured")
            self.assertEqual(result["max_lag_ticks"], 15)
            self.assertAlmostEqual(result["width_change"], -50 / 640, delta=2 / 640)
            self.assertAlmostEqual(
                result["frames"][1]["width_rate"], result["width_change"] / 0.9
            )
            cv2.imwrite(str(root / frames[1]["name"]), np.zeros_like(pattern()))
            self.assertEqual(sequence(manifest), {"status": "missing", "step": 18})

    def test_sequence_rejects_invalid_clocks_and_paths(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            manifest = root / "frames.json"
            base = {"name": "frame-02.png", "step": 2, "tick": 28, "presented": 28}
            cv2.imwrite(str(root / base["name"]), pattern())
            nxt = {"name": "frame-18.png", "step": 18, "tick": 259, "presented": 244}
            for bad in [
                {"presented": 28},
                {"presented": 260},
                {"presented": None},
                {"step": 2},
                {"name": "../frame-18.png"},
                {"name": base["name"]},
            ]:
                manifest.write_text(json.dumps([base, nxt | bad]))
                with self.assertRaises(ValueError):
                    sequence(manifest)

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
