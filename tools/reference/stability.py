"""Describe actual point outcomes from paired release builds."""

import argparse
import json
from collections import Counter
from itertools import pairwise
from pathlib import Path


def strokes(rally):
    actor, start = rally["server"], rally["start"]
    events = rally["events"]
    if not (actor in (0, 1) and 0 < start <= rally["decision"]):
        raise ValueError("Invalid serve")
    hits = []
    for i, event in enumerate(events):
        if (
            event["kind"] not in range(4)
            or event["side"] not in (0, 1)
            or not start <= event["tick"] <= rally["decision"]
            or (i and event["tick"] < events[i - 1]["tick"])
        ):
            raise ValueError("Invalid event sequence")
        if event["kind"] == 0:
            hits.append(i)
    if hits and events[hits[0]]["side"] != actor:
        raise ValueError("Wrong server")
    if any(
        events[a]["side"] == events[b]["side"] or events[a]["tick"] == events[b]["tick"]
        for a, b in pairwise(hits)
    ):
        return None
    results = []
    for a, b in zip(hits, hits[1:] + [len(events)]):
        flight = events[a + 1 : b]
        tables = [e["side"] for e in flight if e["kind"] == 1]
        if b < len(events):
            required = (
                [events[a]["side"], events[b]["side"]]
                if not results
                else [events[b]["side"]]
            )
            if tables == required:
                results.append("continued")
                continue
            # Physical contact on the way out can accompany a point. Keep
            # that event out of bounce-qualified shot counts.
            if events[b]["tick"] != rally["decision"] or b != hits[-1]:
                raise ValueError("Unexpected intervening bounce order")
            if tables == required + [events[b]["side"]]:
                results.append("late_blade")
            elif not tables:
                results.append("blade_before_bounce")
            else:
                raise ValueError("Unexpected terminal bounce order")
            break
        if 1 - events[a]["side"] in tables:
            results.append("unreturned")
        elif any(e["kind"] == 2 for e in flight):
            results.append("net_without_landing")
        elif tables:
            results.append("own_half")
        elif any(e["kind"] == 3 for e in flight):
            results.append("floor")
        else:
            results.append("terminal_blade")
    return results


def read(path):
    seen = {}
    with path.open() as stream:
        for row in stream:
            match = json.loads(row)
            key = (match["seed"], match["level"])
            if key in seen:
                raise ValueError("Duplicate match")
            if key[0] < 0 or key[1] not in range(3) or not match["result"]:
                raise ValueError("Invalid match")
            seen[key] = match
    return seen


def summarize(rows):
    outcomes = [Counter() for _ in range(6)]
    points = excluded = raw = 0
    for match in rows:
        for rally in match["result"]:
            if rally["winner"] is None:
                continue
            points += 1
            raw += sum(e["kind"] == 0 for e in rally["events"]) >= 6
            seq = strokes(rally)
            if seq is None:
                excluded += 1
                continue
            for n, outcome in enumerate(seq[:6]):
                outcomes[n][outcome] += 1
    if not points:
        raise ValueError("No scored points")
    return {
        "matches": len(rows),
        "points": points,
        "raw_six": raw,
        "excluded": excluded,
        "reached": [sum(c.values()) for c in outcomes],
        "outcomes": outcomes,
    }


def matched(paths):
    datasets = [read(path) for path in paths]
    cohort = set.intersection(*(set(rows) for rows in datasets))
    if not cohort:
        raise ValueError("No common completed matches")
    all_keys = set.union(*(set(rows) for rows in datasets))
    return {
        "omitted": sorted(all_keys - cohort),
        "builds": [
            {
                "missing": sorted(all_keys - rows.keys()),
                **summarize([rows[k] for k in sorted(cohort)]),
            }
            for rows in datasets
        ],
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("path", type=Path, nargs="+")
    print(json.dumps(matched(parser.parse_args().path), indent=2))
