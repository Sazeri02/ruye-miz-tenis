"""Summarize native contact samples without joining serves or separate matches."""

import argparse
import csv
import json
from fractions import Fraction
from itertools import groupby, pairwise
from pathlib import Path

import numpy as np
from scenario import HZ, OBSERVATIONS


def read(path):
    last_serve = previous = -1
    with path.open(newline="") as stream:
        for row in csv.DictReader(stream):
            hit = {name: int(row[name]) for name in ("serve_tick", "hit_tick", "side")}
            serve, tick, side = hit["serve_tick"], hit["hit_tick"], hit["side"]
            if not (last_serve <= serve < tick and previous < tick and side in (0, 1)):
                raise ValueError("Invalid match event order or actor")
            if serve != last_serve and serve <= previous:
                raise ValueError("Serve boundary crosses an earlier contact")
            last_serve, previous = serve, tick
            yield hit
    if previous < 0:
        raise ValueError("Empty match sample")


def percentiles(seq):
    return np.percentile(seq, [5, 50, 95]).round(4).tolist() if seq else None


def live_bounds():
    data = json.loads(OBSERVATIONS.read_text())
    live = next(clip for clip in data["review_windows"] if clip["mode"] == "live")
    source = next(row for row in data["sources"] if row["view"] == live["view"])
    unit = Fraction(HZ, source["encoded_fps"])
    return [(e["first"] * unit, e["last"] * unit) for e in live["stroke_windows"]]


def minimum_slack(bounds, ticks):
    """Minimum symmetric expansion of every phase for a single shared clock offset."""
    offsets = [
        (lo - tick, hi - tick) for (lo, hi), tick in zip(bounds, ticks, strict=True)
    ]
    mismatch = max(lo for lo, _ in offsets) - min(hi for _, hi in offsets)
    return float(max(0, mismatch) * 500 / HZ)


def compare(paths):
    gaps = []
    bounds = live_bounds()
    slack = []
    total = 0
    for path in paths:
        for _, events in groupby(read(path), key=lambda r: r["serve_tick"]):
            rally = list(events)
            total += len(rally)
            for start in range(1, len(rally) - len(bounds) + 1):
                window = rally[start : start + len(bounds)]
                if all(a["side"] != b["side"] for a, b in pairwise(window)):
                    slack.append(minimum_slack(bounds, [r["hit_tick"] for r in window]))
            # Start with reception. Omit the service flight.
            for a, b in pairwise(rally[1:]):
                if a["side"] != b["side"]:
                    gaps.append(b["hit_tick"] - a["hit_tick"])
    return {
        "matches": len(paths),
        "contacts": total,
        "windows": len(slack),
        "shared_offset_matches": slack.count(0),
        "best_expansion_ms": round(min(slack), 4) if slack else None,
        "expansion_ms_p05_p50_p95": percentiles(slack),
        "alternating_gaps": len(gaps),
        "gap_ticks_p05_p50_p95": percentiles(gaps),
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv", type=Path, nargs="+")
    args = parser.parse_args()
    print(json.dumps(compare(args.csv), indent=2, allow_nan=False))
