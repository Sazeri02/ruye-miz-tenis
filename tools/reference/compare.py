"""Summarize native contact samples without joining serves or separate matches."""

import argparse
import csv
import json
from fractions import Fraction
from itertools import groupby, pairwise
from pathlib import Path

import numpy as np
from scenario import HZ, OBSERVATIONS


def read(path, seen):
    run = None
    last_serve = previous = -1
    prior = None
    with path.open(newline="") as stream:
        for row in csv.DictReader(stream):
            key = int(row["seed"]), int(row["level"])
            if run is None:
                if key in seen:
                    raise ValueError("Duplicate seed and skill")
                seen.add(key)
                run = key
            if key != run or not 0 <= key[0] <= 2**32 - 1 or key[1] not in range(3):
                raise ValueError("Invalid or mixed match identity")
            hit = {name: int(row[name]) for name in ("serve_tick", "hit_tick", "side")}
            hit["run"] = run
            serve, tick, side = hit["serve_tick"], hit["hit_tick"], hit["side"]
            if not (last_serve <= serve < tick and previous <= tick and side in (0, 1)):
                raise ValueError("Invalid match event order or actor")
            if serve != last_serve and serve <= previous:
                raise ValueError("Serve boundary crosses an earlier contact")
            hit["speed"] = float(row["speed_m_s"])
            if not 0 <= hit["speed"] < np.inf:
                raise ValueError("Invalid contact speed")
            for key in ("x0", "z0", "x1", "z1"):
                x, lo, hi = (
                    float(row[key + suffix]) for suffix in ("", "_min", "_max")
                )
                if not -np.inf < lo <= x <= hi < np.inf:
                    raise ValueError("Position outside sampled root excursion")
                hit[key] = (x, lo, hi)
            # The native probe resets spans after each paddle event.
            # Distinct impulses in one tick have identical ending roots.
            if tick == previous and (
                prior is None
                or side != prior["side"]
                or hit["speed"] == prior["speed"]
                or any(hit[k] != (prior[k][0],) * 3 for k in ("x0", "z0", "x1", "z1"))
            ):
                raise ValueError("Ambiguous same-tick record")
            last_serve, previous, prior = serve, tick, hit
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


def same_side_pairs(hits, key):
    """Mark both physical events. Do not assign separate stroke intent to either."""
    return [[a[key], b[key]] for a, b in pairwise(hits) if a["side"] == b["side"]]


def compare(paths, *, records=None, opening=False, fits=False):
    aligned = []
    gaps = []
    bounds = live_bounds()
    slack = []
    movement = {key: [] for key in ("x0", "z0", "x1", "z1")}
    total = repeated_count = simultaneous = 0
    runs = set()
    best = []
    match_medians = {"x": [], "z": []}
    match_maxima = {"x": [], "z": []}
    for path in paths:
        start_index = len(slack)
        for _, events in groupby(read(path, runs), key=lambda r: r["serve_tick"]):
            rally = list(events)
            total += len(rally)
            repeated = same_side_pairs(rally, "hit_tick")
            repeated_count += len(repeated)
            simultaneous += sum(a == b for a, b in repeated)
            ambiguous = {t for pair in repeated for t in pair}
            end = len(rally) - len(bounds) + 1
            for start in range(1, min(2, end) if opening else end):
                window = rally[start : start + len(bounds)]
                if all(r["hit_tick"] not in ambiguous for r in window):
                    for key, values in movement.items():
                        # The first row also contains motion before the window.
                        lo = min(r[key][1] for r in window[1:])
                        hi = max(r[key][2] for r in window[1:])
                        values.append(hi - lo)
                    ticks = [r["hit_tick"] for r in window]
                    slack.append(minimum_slack(bounds, ticks))
                    if fits and not slack[-1]:
                        # Source frame 0 is an interval on the simulation clock.
                        starts = [
                            (tick - hi, tick - lo)
                            for (lo, hi), tick in zip(bounds, ticks, strict=True)
                        ]
                        left = max(pair[0] for pair in starts)
                        right = min(pair[1] for pair in starts)
                        seed, level = window[0]["run"]
                        aligned.append(
                            {
                                "seed": seed,
                                "level": level,
                                "serve_tick": window[0]["serve_tick"],
                                "ticks": ticks,
                                "first_side": window[0]["side"],
                                "origin_ticks": [float(left), float(right)],
                                "ranges_m": {
                                    k: round(v[-1], 5) for k, v in movement.items()
                                },
                            }
                        )
            # Start with reception. Omit the service flight.
            for a, b in pairwise(rally[1 : 1 + len(bounds)] if opening else rally[1:]):
                if ambiguous.isdisjoint([a["hit_tick"], b["hit_tick"]]):
                    gaps.append(b["hit_tick"] - a["hit_tick"])
        key = rally[0]["run"]
        if records is not None:
            records[key] = None
        if len(slack) > start_index:
            best.append(min(slack[start_index:]))
            for axis in ("x", "z"):
                larger = np.maximum(
                    movement[axis + "0"][start_index:],
                    movement[axis + "1"][start_index:],
                )
                match_medians[axis].append(float(np.median(larger)))
                match_maxima[axis].append(float(max(larger)))
            if records is not None:
                records[key] = (match_medians["x"][-1], match_medians["z"][-1])
    return {
        **({"aligned": aligned} if fits else {}),
        "opening_only": opening,
        "matches_with_windows": len(best),
        "matches_with_fit": best.count(0),
        "match_best_ms_p05_p50_p95": percentiles(best),
        "matches": len(paths),
        "larger_excursion_per_window_m": {
            axis: {
                "match_median_p05_p50_p95": percentiles(match_medians[axis]),
                "match_max_p05_p50_p95": percentiles(match_maxima[axis]),
            }
            for axis in match_medians
        },
        "root_excursion_m_p05_p50_p95": {
            k: percentiles(v) for k, v in movement.items()
        },
        "contacts": total,
        "same_side_pairs": repeated_count,
        "same_tick_pairs": simultaneous,
        "windows": len(slack),
        "shared_offset_matches": slack.count(0),
        "best_expansion_ms": round(min(slack), 4) if slack else None,
        "expansion_ms_p05_p50_p95": percentiles(slack),
        "alternating_gaps": len(gaps),
        "gap_ticks_p05_p50_p95": percentiles(gaps),
    }


def paired(before, after, *, opening=False):
    old, new = {}, {}
    compare(before, records=old, opening=opening)
    compare(after, records=new, opening=opening)
    if old.keys() != new.keys():
        raise ValueError("Use the same seeds and skills in both sets")
    keys = [key for key in old if old[key] is not None and new[key] is not None]
    info = {"pairs": len(old), "eligible": len(keys), "opening_only": opening}
    for i, axis in enumerate(("x", "z")):
        changes = [new[k][i] - old[k][i] for k in keys]
        info[axis] = {
            "median_range_delta_m_p05_p50_p95": percentiles(changes),
            "decreased": sum(v < 0 for v in changes),
            "unchanged": changes.count(0),
        }
    return info


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--opening",
        action="store_true",
        help="Only compare the first four contacts after the service",
    )
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--baseline", type=Path, nargs="+")
    mode.add_argument(
        "--fits", action="store_true", help="Include each unexpanded four-stroke match"
    )
    parser.add_argument("csv", type=Path, nargs="+")
    args = parser.parse_args()
    result = (
        paired(args.baseline, args.csv, opening=args.opening)
        if args.baseline
        else compare(args.csv, opening=args.opening, fits=args.fits)
    )
    print(json.dumps(result, indent=2, allow_nan=False))
