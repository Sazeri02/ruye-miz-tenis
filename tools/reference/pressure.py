"""Reconstruct occupied event slots in completed best-of-five singles traces."""

import argparse
import json
from collections import Counter
from pathlib import Path


def counts(row):
    games = [0, 0]
    points = [0, 0]
    previous = 0
    for rally in row["result"]:
        start, end, winner = rally["start"], rally["decision"], rally["winner"]
        if not (previous < start <= end <= row["ticks"]) or max(games) == 3:
            raise ValueError("Invalid match bounds")
        physical = Counter()
        for event in rally["events"]:
            if not start <= event["tick"] <= end or not 0 <= event["kind"] <= 3:
                raise ValueError("Physical event outside rally")
            physical[event["tick"]] += 1
        previous = end
        cost = 1
        if winner is not None:
            if winner not in (0, 1):
                raise ValueError("Invalid point winner")
            points[winner] += 1
            if points[winner] >= 11 and points[winner] - points[1 - winner] >= 2:
                games[winner] += 1
                points = [0, 0]
                cost += 1 + int(games[winner] == 3)
        for t in sorted({start, end, *physical}):
            yield t, physical[t], int(t == start), cost if t == end else 0
    if previous != row["ticks"] or max(games) != 3 or row.get("games", games) != games:
        raise ValueError("Incomplete match or score mismatch")


def pressure(stream):
    occupancy = Counter()
    physical = Counter()
    high = []
    verified = 0
    seen = set()
    for line in stream:
        row = json.loads(line)
        key = (row["seed"], row.get("level"))
        if key in seen:
            raise ValueError("Duplicate match")
        seen.add(key)
        predicted = list(counts(row))
        if "slots" in row:
            if row["slots"] != [list(packet) for packet in predicted]:
                raise ValueError(f"Release packet mismatch at seed {key[0]}")
            verified += len(predicted)
        for tick, raw, serve, awards in predicted:
            occupancy[raw + serve + awards] += 1
            physical[raw] += 1
            if raw + serve > 13:
                high.append([*key, tick, raw, serve, awards])
    if not occupancy:
        raise ValueError("No events")
    return {
        "matches": len(seen),
        "verified_packets": verified,
        "maximum": max(occupancy),
        "slots": occupancy,
        "physical": physical,
        "fewer_than_three_free": high,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("trace", type=Path)
    with parser.parse_args().trace.open() as source:
        print(json.dumps(pressure(source), indent=2))
