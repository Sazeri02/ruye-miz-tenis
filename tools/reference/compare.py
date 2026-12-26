"""Summarize native contact samples without joining serves or separate matches."""

import argparse
import csv
import json
from itertools import groupby, pairwise
from pathlib import Path

import numpy as np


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


def compare(paths):
    gaps = []
    total = 0
    for path in paths:
        for _, events in groupby(read(path), key=lambda r: r["serve_tick"]):
            rally = list(events)
            total += len(rally)
            # Start with reception. Omit the service flight.
            for a, b in pairwise(rally[1:]):
                if a["side"] != b["side"]:
                    gaps.append(b["hit_tick"] - a["hit_tick"])
    return {
        "matches": len(paths),
        "contacts": total,
        "alternating_gaps": len(gaps),
        "gap_ticks_p05_p50_p95": percentiles(gaps),
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv", type=Path, nargs="+")
    args = parser.parse_args()
    print(json.dumps(compare(args.csv), indent=2, allow_nan=False))
