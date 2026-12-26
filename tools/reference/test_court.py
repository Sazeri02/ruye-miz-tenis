"""Stationary-shot retrieval evaluation with generated court geometry."""

import csv
import io
import json
import tempfile
import unittest
from pathlib import Path

import cv2
import numpy as np
from court import appearance, patches, perimeter, score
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
            annotation.write_text(
                json.dumps({**ANNOTATION, "surface_rgb": [40, 75, 120]})
            )
            rows = list(
                csv.DictReader(io.StringIO(run_cli("court.py", path, annotation)))
            )
        self.assertEqual(len(rows), 30)
        self.assertEqual(sum(int(r["match"]) for r in rows), 30)
        self.assertEqual(rows[15]["elapsed_s"], "0.62")

    def test_appearance(self):
        grid = patches(ANNOTATION)
        base = court()
        anchor = np.array([40.0, 75.0, 120.0])
        for factor in (0.5, 1.0, 1.5):
            med, count, _ = appearance((base * factor).astype(np.uint8), grid, anchor)
            self.assertEqual(count, 4)
            np.testing.assert_allclose(med, anchor * factor, atol=0.5)
        cv2.fillConvexPoly(base, np.array(ANNOTATION["corners"]), (200, 60, 20))
        self.assertEqual(appearance(base, grid, anchor)[1], 0)

    def test_cuts_and_cadence(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "fixture.mkv"
            fixture(path)
            a, b, ann = [
                Path(tmp) / n for n in ("scan.csv", "court.csv", "annotation.json")
            ]
            ann.write_text(json.dumps({**ANNOTATION, "surface_rgb": [40, 75, 120]}))
            a.write_text(run_cli("analyze.py", path, "--frames"))
            b.write_text(run_cli("court.py", path, ann))
            result = json.loads(run_cli("segments.py", a, b, "--minimum", "0.16"))
            self.assertEqual([r["frames"] for r in result], [[0, 24], [25, 29]])
            self.assertEqual([r["span_s"] for r in result], [0.98, 0.16])
            self.assertEqual(len(json.loads(run_cli("segments.py", a, b))), 1)

    def test_sampling_gaps(self):
        from segments import segments

        ts = [0, 40, 80, 5080, 5120, 5160]
        a = [
            {
                "pts": t,
                "time_base": "1/1000",
                "frame": i,
                "elapsed_s": str(t / 1000),
                "cut_candidate": 0,
            }
            for i, t in enumerate(ts)
        ]
        b = [dict(r, match=1, supported=4, mid=70, spread=2) for r in a]
        self.assertEqual(list(segments(a, b, 0.5)), [])
        out = list(segments(a, b, 0))
        self.assertEqual([r["frames"] for r in out], [[0, 2], [3, 5]])
        self.assertEqual([r["max_gap_s"] for r in out], [0.04, 0.04])
        self.assertEqual(next(iter(segments(a, b, 0, 5)))["max_gap_s"], 5)
        b[1]["match"] = 0
        self.assertEqual(next(iter(segments(a, b, 0)))["max_gap_s"], 0)

    def test_clock_mismatch(self):
        from segments import segments

        scan = [
            {
                "frame": 0,
                "pts": 1234,
                "time_base": "1/25",
                "elapsed_s": "0",
                "cut_candidate": 0,
            }
        ]
        court_rows = [{"frame": 0, "elapsed_s": ".04", "match": 0, "supported": 3}]
        with self.assertRaisesRegex(ValueError, "Mismatched"):
            list(segments(scan, court_rows, 0))
        court_rows[0]["elapsed_s"] = "0"
        court_rows[0]["supported"] = ""
        with self.assertRaisesRegex(ValueError, "anchored"):
            list(segments(scan, court_rows, 0))

    def test_obscured_patches(self):
        grid = patches(ANNOTATION)
        im = court()
        anchor = np.array([40.0, 75.0, 120.0])
        im[grid[0][0], grid[1][0]] = 240
        med, count, levels = appearance(im, grid, anchor)
        np.testing.assert_equal(med, anchor)
        self.assertEqual(count, 3)
        self.assertIsNone(levels[0])
        im[grid[0][1], grid[1][1]] = 240
        med, count, levels = appearance(im, grid, anchor)
        self.assertEqual(count, 2)
        self.assertTrue(all(v is None for v in [*med, *levels]))

    def test_gradient(self):
        grid = patches(ANNOTATION)
        im = court()
        for i in range(4):
            im[grid[0][i], grid[1][i]] += i * 5
        _, count, levels = appearance(im, grid, np.array([40.0, 75.0, 120.0]))
        self.assertEqual(count, 4)
        self.assertEqual(levels[-2], 15)
        np.testing.assert_allclose(np.diff(levels[:4]), [5, 5, 5])

    def test_occluded_side_and_pan(self):
        probes = perimeter(ANNOTATION)
        im = court()
        im[245:, :] = 0
        self.assertEqual(np.count_nonzero(score(im, probes) >= 0.6), 3)
        for dx in (-12, 12, 26):
            self.assertLess(np.count_nonzero(score(court(dx), probes) >= 0.6), 3)


if __name__ == "__main__":
    unittest.main()
