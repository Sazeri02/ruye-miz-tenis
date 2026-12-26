"""Join geometric candidates and exact video times without crossing cuts or gaps."""

import argparse
import csv
import json
from fractions import Fraction
from pathlib import Path

import numpy as np


def summarize(group):
    start = group[0]
    stop = group[-1]
    return {
        "frames": [start[0], stop[0]],
        "elapsed_s": [float(start[1]), float(stop[1])],
        "span_s": float(stop[1] - start[1]),
        "count": len(group),
        "levels_p10_p50_p90": np.percentile([row[2] for row in group], [10, 50, 90])
        .round(3)
        .tolist(),
        "spread_p90": round(float(np.percentile([row[3] for row in group], 90)), 3),
    }


def segments(scan, court, minimum):
    if minimum < 0:
        raise ValueError("Negative minimum span")
    group = []
    previous = None
    for i, (a, b) in enumerate(zip(scan, court, strict=True)):
        pts = int(a["pts"]) * Fraction(a["time_base"])
        if i == 0:
            first = pts
        t = pts - first
        if (
            int(a["frame"]) != i
            or int(b["frame"]) != i
            or any(
                abs(Fraction(r["elapsed_s"]) - t) > Fraction(1, 10**8) for r in (a, b)
            )
            or (previous is not None and t <= previous)
        ):
            raise ValueError("Mismatched scan clocks or frame indices")
        if b["supported"] == "":
            raise ValueError("Requires an anchored court scan")
        matches = int(b["match"]) == 1
        if group and (int(a["cut_candidate"]) or not matches):
            if group[-1][1] - group[0][1] >= minimum:
                yield summarize(group)
            group = []
        if matches:
            group.append((i, t, float(b["mid"]), float(b["spread"])))
        previous = t
    if group and group[-1][1] - group[0][1] >= minimum:
        yield summarize(group)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("scan", type=Path)
    parser.add_argument("court", type=Path)
    parser.add_argument(
        "--minimum",
        type=Fraction,
        default=Fraction(1, 2),
        help="Minimum span in seconds",
    )
    args = parser.parse_args()
    with args.scan.open(newline="") as a, args.court.open(newline="") as b:
        result = list(segments(csv.DictReader(a), csv.DictReader(b), args.minimum))
    print(json.dumps(result, indent=2, allow_nan=False))
