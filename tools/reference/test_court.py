"""Stationary-shot retrieval evaluation with generated court geometry."""

import csv
import io
import json
import tempfile
import unittest
from pathlib import Path

import cv2
import numpy as np
from court import perimeter, score
from test_reference import fixture, run_cli

ANNOTATION = {
    "size": [640, 360],
    "corners": [[170, 260], [470, 260], [410, 125], [230, 125]],
}


def court(offset=0):
    rgb = np.full((360, 640, 3), 36, np.uint8)
    cv2.fillConvexPoly(
        rgb, np.array(ANNOTATION["corners"]) + [offset, 0], (40, 75, 120)
    )
    return rgb


class CourtTest(unittest.TestCase):
    def test_search_entry(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "fixture.mkv"
            fixture(path)
            annotation = Path(tmp) / "court.json"
            annotation.write_text(json.dumps(ANNOTATION))
            rows = list(
                csv.DictReader(io.StringIO(run_cli("court.py", path, annotation)))
            )
        self.assertEqual(len(rows), 30)
        self.assertEqual(sum(int(r["match"]) for r in rows), 30)
        self.assertEqual(rows[15]["elapsed_s"], "0.62")

    def test_occluded_side_and_pan(self):
        probes = perimeter(ANNOTATION)
        im = court()
        im[245:, :] = 0
        self.assertEqual(np.count_nonzero(score(im, probes) >= 0.6), 3)
        for dx in (-12, 12, 26):
            self.assertLess(np.count_nonzero(score(court(dx), probes) >= 0.6), 3)


if __name__ == "__main__":
    unittest.main()
