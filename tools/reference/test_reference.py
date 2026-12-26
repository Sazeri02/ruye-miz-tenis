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
            cv2.fillConvexPoly(
                im,
                np.array([[170, 260], [470, 260], [410, 125], [230, 125]]),
                (120, 75, 40),
            )
            cv2.line(im, (310, 125), (310, 260), (245, 245, 245), 2)
            if i not in (9, 10):
                cv2.circle(im, (202 + 9 * i, 190), 3, (250, 250, 250), -1)
            frame = av.VideoFrame.from_ndarray(im, format="bgr24")
            frame.pts = 40 * i + (20 if i >= 15 else 0)
            frame.time_base = Fraction(1, 1000)
            output.mux(stream.encode(frame))
        output.mux(stream.encode())


def run_cli(script, *args):
    return subprocess.check_output(
        [sys.executable, "-B", str(Path(__file__).with_name(script)), *args], text=True
    )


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
        self.assertEqual((m["width"], m["height"], m["decoded_frames"]), (640, 360, 30))
        self.assertEqual(m["first_pts_s"], 0)
        self.assertEqual(m["last_pts_s"], 1.18)
        self.assertEqual(m["delta_s_counts"], {"1/25": 28, "3/50": 1})
        self.assertEqual(m["cut_candidates"], [25])

    def test_each_frame(self):
        rows = list(
            csv.DictReader(io.StringIO(run_cli("analyze.py", self.path, "--frames")))
        )
        self.assertEqual([int(r["frame"]) for r in rows], list(range(30)))
        self.assertEqual(rows[0]["delta_s"], "")
        self.assertEqual(float(rows[15]["delta_s"]), 0.06)
        self.assertEqual(float(rows[15]["elapsed_s"]), 0.62)
        self.assertEqual(sum(int(r["cut_candidate"]) for r in rows), 1)

    def test_track(self):
        rows = list(
            csv.DictReader(
                io.StringIO(
                    run_cli("track.py", self.path, "0", "29", "--diameter", "6")
                )
            )
        )
        self.assertEqual(len(rows), 30)
        for i, state in [(0, "initial"), (9, "missing"), (10, "missing"), (25, "cut")]:
            self.assertEqual(rows[i]["state"], state)
            self.assertEqual((rows[i]["u"], rows[i]["v"]), ("", ""))
        measured = [r for r in rows if r["state"] in ("candidate", "split")]
        self.assertEqual(len(measured), 26)
        self.assertEqual(rows[12]["state"], "split")
        self.assertEqual(rows[12]["count"], "2")
        for r in measured:
            self.assertAlmostEqual(float(r["u"]), 202 + 9 * int(r["frame"]))
            self.assertAlmostEqual(float(r["v"]), 190)
        self.assertEqual(float(rows[15]["elapsed_s"]), 0.62)

    def test_reject_competing_balls(self):
        from track import candidates, repair_split

        for offset in (8, 12, 25):
            old = np.full((40, 80), 40, np.uint8)
            new = old.copy()
            for x in [30, 30 + offset]:
                cv2.circle(new, (x, 20), 3, 230, -1)
            pair = candidates(new, old, 6)
            self.assertEqual(len(pair), 2)
            self.assertIsNone(repair_split(new, old, pair, 6))

    def test_horizontal_marking(self):
        from track import candidates, repair_split

        old = np.full((40, 80), 40, np.uint8)
        old[19:22, :] = 245
        new = old.copy()
        cv2.circle(new, (30, 20), 3, 230, -1)
        pair = candidates(new, old, 6)
        np.testing.assert_allclose(repair_split(new, old, pair, 6)[:2], [30, 20])
        old[19:22, 25] = 40
        self.assertIsNone(repair_split(new, old, pair, 6))

    def test_review(self):
        scan = self.path.with_suffix(".csv")
        scan.write_text(run_cli("analyze.py", self.path, "--frames"))
        result = json.loads(
            run_cli("rally.py", scan, Path(__file__).with_name("example.json"))
        )
        self.assertEqual(result["span_s"], 0.86)
        self.assertEqual(
            result["strokes"][1]["since_previous"],
            {"seconds": [0.32, 0.42], "ticks": [76, 101]},
        )
        self.assertEqual(
            result["strokes"][2]["since_previous"]["seconds"], [0.24, 0.38]
        )
        self.assertIsNone(result["poses"][0]["knee"])
        elbow = result["poses"][0]["elbow"]
        self.assertEqual(elbow["projected_deg"], 90.0)
        np.testing.assert_allclose(elbow["range_deg"], [76.6, 103.4], atol=0.1)

    def test_reject_cross_cut_and_bad_landmarks(self):
        from rally import joint, summarize

        self.assertIsNone(joint([[0, 0], [2, 1], [4, 5]], 2))
        rows = list(
            csv.DictReader(io.StringIO(run_cli("analyze.py", self.path, "--frames")))
        )
        data = json.loads(Path(__file__).with_name("example.json").read_text())
        data["range"] = [0, 29]
        with self.assertRaisesRegex(ValueError, "cut"):
            summarize(rows, data)
        data["range"] = [3, 24]
        data["strokes"][1]["bracket"] = [4, 7]
        with self.assertRaisesRegex(ValueError, "overlap"):
            summarize(rows, data)

    def test_thirtieths_on_240hz_grid(self):
        from rally import summarize

        rows = [
            {
                "frame": i,
                "pts": (i + 100) * 3000,
                "time_base": "1/90000",
                "elapsed_s": round(i / 30, 9),
                "cut_candidate": 0,
            }
            for i in range(3)
        ]
        review = {
            "range": [0, 2],
            "landmark_radius_px": 1,
            "strokes": [{"side": 0, "stroke": "unknown", "bracket": [1, 2]}],
        }
        report = summarize(rows, review)
        self.assertEqual(report["strokes"][0]["offset"]["ticks"], [8, 16])
        rows[1]["elapsed_s"] = 0.04
        with self.assertRaisesRegex(ValueError, "Inconsistent"):
            summarize(rows, review)

    def test_ffprobe(self):
        import shutil

        if not shutil.which("ffprobe"):
            self.skipTest("System FFprobe unavailable")
        output = subprocess.check_output(
            [
                "ffprobe",
                "-v",
                "error",
                "-select_streams",
                "v:0",
                "-show_entries",
                "frame=best_effort_timestamp:stream=time_base",
                "-of",
                "json",
                str(self.path),
            ],
            text=True,
        )
        independent = json.loads(output)
        rows = list(
            csv.DictReader(io.StringIO(run_cli("analyze.py", self.path, "--frames")))
        )
        self.assertEqual(
            [int(r["pts"]) for r in rows],
            [f["best_effort_timestamp"] for f in independent["frames"]],
        )
        self.assertEqual(
            {r["time_base"] for r in rows}, {independent["streams"][0]["time_base"]}
        )


def camera_fixture():
    # Independent projection using a look-at basis in studio world coordinates.
    pos = np.array([1.2, 3.5, 7.1])
    forward = np.array([0.0, 0.8, 0.0]) - pos
    forward /= np.linalg.norm(forward)
    right = np.cross(forward, [0.0, 1.0, 0.0])
    right /= np.linalg.norm(right)
    down = np.cross(forward, right)

    def uv(x, y, z):
        v = np.asarray([x, y, z]) - pos
        return [
            320 + 860 * (v @ right) / (v @ forward),
            180 + 860 * (v @ down) / (v @ forward),
        ]

    corners = [
        uv(x, 0.76, z)
        for x, z in [(-0.7625, 1.37), (0.7625, 1.37), (0.7625, -1.37), (-0.7625, -1.37)]
    ]
    return {
        "size": [640, 360],
        "corners": corners,
        "pixel_bound": 1,
        "net": [uv(x, 0.9125, 0) for x in (-0.7625, 0.7625)],
    }


class CalibrationTest(unittest.TestCase):
    def test_independent_projection(self):
        with tempfile.TemporaryDirectory() as tmp:
            file = Path(tmp) / "annotation.json"
            file.write_text(json.dumps(camera_fixture()))
            out = json.loads(run_cli("calibrate.py", file, "--samples", "32"))
        np.testing.assert_allclose(out["position_m"], [1.2, 3.5, 7.1], atol=1e-6)
        self.assertAlmostEqual(
            out["vertical_fov_deg"], np.degrees(2 * np.arctan(180 / 860))
        )
        self.assertLess(max(out["net_errors_px"]), 1e-5)
        baked = np.array(out["matrix_world_column_major"]).reshape(4, 4).T
        np.testing.assert_allclose(baked[:3, 3], out["position_m"])
        self.assertAlmostEqual(np.linalg.det(baked[:3, :3]), 1)
        center = np.linalg.inv(baked) @ [0, 0.8, 0, 1]
        self.assertLess(center[2], 0)
        np.testing.assert_allclose(center[:2], [0, 0], atol=1e-6)
        lo, hi = out["sensitivity"]["xyz_m_vfov_deg_p05_p95"]
        self.assertLess(lo[-1], out["vertical_fov_deg"])
        self.assertGreater(hi[-1], out["vertical_fov_deg"])

    def test_bad_corners(self):
        from calibrate import calibrate

        data = camera_fixture()
        data["corners"][1] = data["corners"][2]
        with self.assertRaises(ValueError):
            calibrate(data, 32)


if __name__ == "__main__":
    unittest.main()
