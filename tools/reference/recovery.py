"""Inspect presented animation samples around physical contacts in one point."""

import argparse
import json
from itertools import pairwise
from math import dist
from pathlib import Path
from statistics import median

from compare import live_bounds, minimum_slack, same_side_pairs
from scenario import HZ


def presentations(frames):
    """App publishes a canvas tick after the animation hook, visible on its next call."""
    seen = {}
    displayed = []
    last_update = last_shown = -1
    for frame in frames:
        tick, shown = frame["tick"], frame["previousPresentation"]
        if not (
            type(tick) is int
            and type(shown) is int
            and tick > last_update
            and last_shown <= shown < tick
            and (shown == -1 or shown in seen)
        ):
            raise ValueError("Unknown or non-monotone presentation tick")
        if shown > last_shown:
            displayed.append(seen[shown])
        seen[tick] = frame
        last_update, last_shown = tick, shown
    if not displayed:
        raise ValueError("No confirmed presentations")
    return displayed


def phases(samples, tick, side):
    """Look for a visible finish followed by a second contact cue around one hit."""
    before = [
        f
        for f in samples
        if tick - 15 <= f["tick"] < tick
        and f["players"][side]["stage"] == "follow-through"
    ]
    after = [
        f
        for f in samples
        if tick <= f["tick"] <= tick + 15 and f["players"][side]["stage"] == "contact"
    ]
    return {
        "early_finish_tick": before[-1]["tick"] if before else None,
        "contact_tick": after[0]["tick"] if after else None,
        "reversal_detected": bool(before and after),
    }


def motion(samples, tick, side):
    """Short-window world-space distances. No interpolation between rig updates."""
    around = [
        (f["tick"], f["players"][side]) for f in samples if abs(f["tick"] - tick) <= 15
    ]
    if len(around) < 2 or "blade" not in around[0][1]:
        return None
    poses = [p for _, p in around]
    heights = [p["hipHeight"] for p in poses]
    result = {
        "span_ticks": [around[0][0], around[-1][0]],
        "max_grip_error_mm": 1000 * max(p["gripError"] for p in poses),
        "hip_height_span_mm": 1000 * (max(heights) - min(heights)),
        "foot_path_mm": [
            1000 * sum(dist(a["feet"][i], b["feet"][i]) for a, b in pairwise(poses))
            for i in (0, 1)
        ],
    }
    for joint in ("blade", "hand", "elbow"):
        result[joint + "_max_interval_m_s"] = max(
            dist(a[joint], b[joint]) * HZ / (tb - ta)
            for (ta, a), (tb, b) in pairwise(around)
        )
    return result


def footwork(frames, side):
    """Report animated ankle displacement between samples marked as planted."""
    poses = [f["players"][side] for f in frames]
    paths = []
    rests = []
    for i in (0, 1):
        resting = [p["feet"][i][1] for p in poses if not p["swinging"][i]]
        if resting:
            rests.append(median(resting))
        planted = [
            1000 * dist(a["feet"][i], b["feet"][i])
            for a, b in pairwise(poses)
            if not a["swinging"][i] and not b["swinging"][i]
        ]
        paths.append(
            {
                "plant_intervals": len(planted),
                "plant_max_delta_mm": max(planted, default=None),
                "swing_starts": sum(
                    not a["swinging"][i] and b["swinging"][i]
                    for a, b in pairwise(poses)
                ),
            }
        )
    x, _, z = zip(*(p["root"] for p in poses), strict=True)
    # The far player faces the opposite way in court coordinates.
    widths = [
        (p["feet"][1][0] - p["feet"][0][0]) * (1 if side == 0 else -1) for p in poses
    ]
    lifted = None
    if len(rests) == 2:
        lifted = sum(
            all(ankle[1] - y > 0.005 for ankle, y in zip(p["feet"], rests, strict=True))
            for p in poses
        )
    return {
        "root_range_xz_m": [max(x) - min(x), max(z) - min(z)],
        "hip_min_m": min(p["hipHeight"] for p in poses),
        "feet": paths,
        "both_swing_samples": sum(all(p["swinging"]) for p in poses),
        "both_ankles_raised_over_5mm_samples": lifted,
        "signed_stance_min_max_m": [min(widths), max(widths)],
    }


def summarize(trace):
    frames = trace["frames"]
    shown = presentations(frames)
    events = trace["events"]
    serves = [e for e in events if e["kind"] == "serve"]
    if len(serves) != 1:
        raise ValueError("Require exactly one service")
    hits = [e for e in events if e["kind"] == "paddle"]
    if (
        not hits
        or hits[0]["side"] != serves[0]["side"]
        or hits[0]["tick"] <= serves[0]["tick"]
        or any(hit["side"] not in (0, 1) for hit in hits)
        or any(b["tick"] <= a["tick"] for a, b in pairwise(hits))
    ):
        raise ValueError("Invalid contact order or actor")
    # Two physical taps can belong to one stroke. Keep the markers, but
    # exclude every gap or comparison touching either uncertain endpoint.
    repeated = same_side_pairs(hits, "tick")
    uncertain = {tick for pair in repeated for tick in pair}
    post_service = [e["tick"] for e in hits[1:]]
    bounds = live_bounds()
    count = len(bounds)
    slack = [
        minimum_slack(bounds, post_service[i : i + count])
        for i in range(len(post_service) - count + 1)
        if uncertain.isdisjoint(post_service[i : i + count])
    ]
    rows = []
    for hit in hits:
        t, side = hit["tick"], hit["side"]
        first = next((f for f in shown if f["tick"] >= t), None)
        rows.append(
            {
                "tick": t,
                "side": side,
                "ambiguous_stroke": t in uncertain,
                "first_shown_delay_ticks": first["tick"] - t if first else None,
                "first_stage": first["players"][side]["stage"] if first else None,
                "updated": phases(frames, t, side),
                "submitted": phases(shown, t, side),
                "motion": motion(frames, t, side),
            }
        )
    end = next((e["tick"] for e in events if e["kind"] == "point"), frames[-1]["tick"])
    live = [f for f in frames if hits[0]["tick"] <= f["tick"] < end]
    movement = {}
    if live and "swinging" in live[0]["players"][0]:
        widths = [f["tableWidth"] for f in live]
        movement = {
            "poses": len(live),
            "width_min_max": [min(widths), max(widths)],
            "players": [footwork(live, i) for i in (0, 1)],
        }
    return {
        "after_service": movement,
        "updates": len(frames),
        "confirmed_presentations": len(shown),
        "same_side_pairs": repeated,
        "post_service_gap_ticks": [
            b - a
            for a, b in pairwise(post_service)
            if a not in uncertain and b not in uncertain
        ],
        "window_expansion_ms": slack,
        "hz": HZ,
        "contacts": rows,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("trace", type=Path)
    args = parser.parse_args()
    print(
        json.dumps(
            summarize(json.loads(args.trace.read_text())), indent=2, allow_nan=False
        )
    )
