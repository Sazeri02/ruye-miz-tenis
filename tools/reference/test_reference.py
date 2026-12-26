"""End-to-end tests use temporary, procedurally drawn video only."""

import csv
import io
import json
import subprocess
import sys
import tempfile
import unittest
from fractions import Fraction
from pathlib import Path

import av
import cv2
import numpy as np


def fixture(path):
    """Synthetic sequence with a variable frame interval and a hard cut."""
    with av.open(str(path), mode="w") as output:
        stream = output.add_stream("ffv1", rate=25)
        stream.codec_context.width, stream.codec_context.height = 640, 360
        stream.codec_context.pix_fmt = "yuv420p"
        stream.codec_context.time_base = Fraction(1, 1000)
        for i in range(30):
            im = np.full((360, 640, 3), 36 if i < 25 else 175, np.uint8)
            cv2.fillConvexPoly(im, np.array([[170,260],[470,260],[410,125],[230,125]]),
                               (120,75,40))
            cv2.line(im, (310,125), (310,260), (245,245,245), 2)
            if i not in (9,10):
                cv2.circle(im, (202+9*i, 190), 3, (250,250,250), -1)
            frame = av.VideoFrame.from_ndarray(im, format="bgr24")
            frame.pts = 40*i + (20 if i >= 15 else 0)
            frame.time_base = Fraction(1, 1000)
            output.mux(stream.encode(frame))
        output.mux(stream.encode())


def run_cli(script, *args):
    return subprocess.check_output([sys.executable, str(Path(__file__).with_name(script)),
                                    *args], text=True)


class ReferenceTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path = Path(tmp.name) / "private-name.mkv"
        fixture(self.path)

    def test_metadata(self):
        output = run_cli("analyze.py", self.path)
        self.assertNotIn("private-name", output)
        m = json.loads(output)
        self.assertEqual((m["width"], m["height"], m["decoded_frames"]), (640,360,30))
        self.assertEqual(m["first_pts_s"], 0)
        self.assertEqual(m["last_pts_s"], 1.18)
        self.assertEqual(m["delta_s_counts"], {"1/25":28, "3/50":1})
        self.assertEqual(m["cut_candidates"], [25])

    def test_each_frame(self):
        rows = list(csv.DictReader(io.StringIO(run_cli("analyze.py", self.path, "--frames"))))
        self.assertEqual([int(r["frame"]) for r in rows], list(range(30)))
        self.assertEqual(rows[0]["delta_s"], "")
        self.assertEqual(float(rows[15]["delta_s"]), .06)
        self.assertEqual(float(rows[15]["elapsed_s"]), .62)
        self.assertEqual(sum(int(r["cut_candidate"]) for r in rows), 1)


if __name__ == "__main__":
    unittest.main()
