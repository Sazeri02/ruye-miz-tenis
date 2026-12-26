"""Inspect presented animation samples around physical contacts in one point."""

import argparse
import json
from itertools import pairwise
from pathlib import Path

from compare import live_bounds, minimum_slack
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


def summarize(trace):
    frames = trace["frames"]
    shown = presentations(frames)
    events = trace["events"]
    if sum(e["kind"] == "serve" for e in events) != 1:
        raise ValueError("Require exactly one service")
    hits = [e for e in events if e["kind"] == "paddle"]
    if not hits or any(
        b["tick"] <= a["tick"] or a["side"] == b["side"] for a, b in pairwise(hits)
    ):
        raise ValueError("Require alternating physical contacts")
    post_service = [e["tick"] for e in hits[1:]]
    bounds = live_bounds()
    count = len(bounds)
    slack = [
        minimum_slack(bounds, post_service[i : i + count])
        for i in range(len(post_service) - count + 1)
    ]
    rows = []
    for hit in hits:
        t, side = hit["tick"], hit["side"]
        first = next((f for f in shown if f["tick"] >= t), None)
        rows.append(
            {
                "tick": t,
                "side": side,
                "first_shown_delay_ticks": first["tick"] - t if first else None,
                "first_stage": first["players"][side]["stage"] if first else None,
            }
        )
    return {
        "updates": len(frames),
        "confirmed_presentations": len(shown),
        "post_service_gap_ticks": [b - a for a, b in pairwise(post_service)],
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
