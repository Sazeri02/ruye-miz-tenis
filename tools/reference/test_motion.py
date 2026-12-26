"""Quantitative failure cases for candidate extraction on small moving objects."""

import csv
import io
import tempfile
import unittest
from pathlib import Path

import av
import cv2
import numpy as np
from test_reference import run_cli


def sample(x, blur=0):
    im = np.full((96, 320), 45, np.uint8)
    cv2.circle(im, (x, 48), 3, 245, -1)
    return cv2.blur(im, (blur + 1, 1))


def capture(images, *options, pts=None):
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / "generated.mkv"
        with av.open(str(path), mode="w") as out:
            stream = out.add_stream("ffv1", rate=25)
            c = stream.codec_context
            c.width, c.height, c.pix_fmt = 320, 96, "gray"
            for i, im in enumerate(images):
                frame = av.VideoFrame.from_ndarray(im, format="gray")
                if pts:
                    frame.pts = pts[i]
                out.mux(stream.encode(frame))
            out.mux(stream.encode())
        scale = [] if "--broadside-px" in options else ["--diameter", "6"]
        csv_text = run_cli(
            "track.py", path, "0", str(len(images) - 1), *scale, *options
        )
        return list(csv.DictReader(io.StringIO(csv_text)))


class MotionTest(unittest.TestCase):
    def test_smear(self):
        xs = list(range(35, 280, 22))
        for length in (12, 16, 20):
            rows = capture([sample(x, length) for x in xs], "--blur")
            for row, x in zip(rows[1:], xs[1:], strict=True):
                self.assertEqual(row["state"], "streak")
                self.assertLess(abs(float(row["u"]) - x), 0.03)
        blank = np.full((96, 320), 45, np.uint8)
        glare = blank.copy()
        glare[24:35, 30:41] = 125
        dual = np.maximum(sample(45, 16), sample(215, 16))
        rows = capture([blank, glare, blank, dual], "--blur")
        self.assertEqual(rows[1]["state"], "missing")
        self.assertEqual(rows[3]["state"], "ambiguous")
        self.assertEqual(rows[3]["u"], "")

    def test_distractions(self):
        xs = list(range(30, 230, 20))
        images = [sample(x) for x in xs]
        for k in [3, 4, 5, 8]:
            images[k] = np.maximum(images[k], sample(290 - k * 4))
        rows = capture(images, "--continuity")
        self.assertEqual(
            [int(r["frame"]) for r in rows if r["state"] == "gated"], [3, 4, 5, 8]
        )
        self.assertEqual([float(r["u"]) for r in rows[1:]], xs[1:])
        from track import gate

        history = [(0, (0, 5)), (40, (10, 5))]
        self.assertIsNone(gate(history, 80, [(16, 5), (24, 5)], 6))
        self.assertEqual(gate(history, 120, [(20, 5), (30, 5)], 6), (30, 5))

    def test_discontinuity(self):
        images = [sample(x) for x in [30, 50, 70, 260, 110, 130]]
        rows = capture(images, "--continuity")
        self.assertEqual(rows[3]["state"], "discontinuity")
        self.assertEqual(rows[3]["u"], "")
        self.assertEqual(rows[4]["u"], "110.0")
        rows = capture(images, "--continuity", pts=[0, 1, 2, 10, 11, 12])
        self.assertEqual(rows[3]["state"], "gap")
        self.assertEqual(rows[3]["u"], "")
        self.assertEqual(rows[4]["u"], "110.0")

    def test_broadcast_scale(self):
        images = []
        for i, blur in enumerate([0, 0, 2, 4, 6, 8]):
            im = np.full((96, 320), 55, np.uint8)
            cv2.circle(im, (50 + 20 * i, 48), 1, 245, -1)
            images.append(cv2.blur(im, (blur + 1, 1)))
        rows = capture(images, "--broadside-px", "201.6")
        self.assertEqual(
            [r["u"] for r in rows[1:]], ["70.0", "90.0", "110.0", "130.0", ""]
        )
        self.assertEqual([r["thin"] for r in rows[1:]], ["0", "1", "1", "1", ""])
        self.assertEqual(sum(bool(r["u"]) for r in capture(images)), 1)

    def test_slow(self):
        xs = [80, 81, 83, 86, 91, 98, 97, 95, 92, 87, 80]
        rows = capture([sample(x) for x in xs])
        errors = [
            abs(float(row["u"]) - x) for row, x in zip(rows[1:], xs[1:], strict=True)
        ]
        self.assertLessEqual(max(errors), 0.25)
        self.assertEqual(rows[1]["state"], "overlap")


if __name__ == "__main__":
    unittest.main()
