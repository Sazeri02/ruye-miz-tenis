"""Audit reviewed stroke brackets and visible projected joints against frame PTS."""

import argparse
import csv
import itertools
import json
import math
from fractions import Fraction
from pathlib import Path

import numpy as np
from calibrate import pixel_array

STROKES = ("serve", "forehand", "backhand", "unknown")
JOINTS = ("elbow", "knee")
HZ = 240


def joint(points, radius):
    if points is None:
        return None
    a, pivot, b = pixel_array(points, 3)
    u, v = a - pivot, b - pivot
    lengths = np.array([np.linalg.norm(u), np.linalg.norm(v)])
    if min(lengths) <= 2 * radius:
        return None
    cosine = np.dot(u, v) / np.prod(lengths)
    angle = math.degrees(math.acos(np.clip(cosine, -1.0, 1.0)))
    # Each endpoint can move within radius, hence relative vector error <= 2r.
    bound = sum(math.degrees(math.asin(2 * radius / d)) for d in lengths)
    return {
        "projected_deg": angle,
        "range_deg": [max(0.0, angle - bound), min(180.0, angle + bound)],
    }


def bracket(raw, limit):
    lo, hi = raw
    if type(lo) is not int or type(hi) is not int or not 0 <= lo <= hi < limit:
        raise ValueError("Frame bracket outside scan")
    return lo, hi


def interval(a, b):
    return {
        "seconds": [float(a), float(b)],
        "ticks": [math.floor(a * HZ), math.ceil(b * HZ)],
    }


def summarize(rows, review):
    pts = [int(row["pts"]) * Fraction(row["time_base"]) for row in rows]
    times = [t - pts[0] for t in pts]
    if any(
        not math.isclose(float(t), float(r["elapsed_s"]), rel_tol=0, abs_tol=1e-8)
        for t, r in zip(times, rows, strict=True)
    ):
        raise ValueError("Inconsistent PTS and elapsed columns")
    if (
        not times
        or times[0] != 0
        or any(t <= p for p, t in itertools.pairwise(times))
        or any(int(r["frame"]) != i for i, r in enumerate(rows))
    ):
        raise ValueError("Expected a complete monotone frame scan")
    radius = float(review["landmark_radius_px"])
    if not 0 < radius <= 100:
        raise ValueError("Invalid landmark radius")
    start, stop = bracket(review["range"], len(rows))
    if any(int(rows[i]["cut_candidate"]) for i in range(start + 1, stop + 1)):
        raise ValueError("Segment crosses a cut candidate")
    events = []
    previous = None
    for entry in review["strokes"]:
        a, b = bracket(entry["bracket"], len(rows))
        side = entry["side"]
        stroke = entry["stroke"]
        if (
            type(side) is not int
            or side not in (0, 1)
            or stroke not in STROKES
            or not start <= a < b <= stop
        ):
            raise ValueError("Invalid stroke or unbounded contact")
        event = {
            "side": side,
            "stroke": stroke,
            "frames": [a, b],
            "offset": interval(times[a] - times[start], times[b] - times[start]),
        }
        if previous:
            c, d = previous
            if a < d:
                raise ValueError("Contact brackets overlap or are out of order")
            event["since_previous"] = interval(times[a] - times[d], times[b] - times[c])
        previous = a, b
        events.append(event)
    poses = []
    for annotation in review.get("poses", []):
        i = annotation["frame"]
        side = annotation["side"]
        if (
            type(i) is not int
            or not start <= i <= stop
            or type(side) is not int
            or side not in (0, 1)
        ):
            raise ValueError("Pose outside rally")
        pose = {"frame": i, "side": side, "elapsed_s": float(times[i])}
        for name in JOINTS:
            pose[name] = joint(annotation.get(name), radius)
        poses.append(pose)
    return {
        "range": [start, stop],
        "elapsed_s": [float(times[start]), float(times[stop])],
        "span_s": float(times[stop] - times[start]),
        "hz": HZ,
        "strokes": events,
        "landmark_radius_px": radius,
        "poses": poses,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("frames", type=Path)
    parser.add_argument("review", type=Path)
    args = parser.parse_args()
    with args.frames.open(newline="") as source:
        result = summarize(
            list(csv.DictReader(source)), json.loads(args.review.read_text())
        )
    print(json.dumps(result, indent=2, allow_nan=False))
