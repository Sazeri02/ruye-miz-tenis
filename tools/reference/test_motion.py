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


def capture(images, *options):
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / "generated.mkv"
        with av.open(str(path), mode="w") as out:
            stream = out.add_stream("ffv1", rate=25)
            c = stream.codec_context
            c.width, c.height, c.pix_fmt = 320, 96, "gray"
            for im in images:
                out.mux(stream.encode(av.VideoFrame.from_ndarray(im, format="gray")))
            out.mux(stream.encode())
        csv_text = run_cli(
            "track.py", path, "0", str(len(images) - 1), "--diameter", "6", *options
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
