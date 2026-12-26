"""Summarize a complete QA replay with both server roles per control pattern."""

import argparse
import json
from collections import Counter
from pathlib import Path

from stability import strokes


def breakdown(stream):
    profiles = [Counter() for _ in range(4)]
    count = 0
    for seed, line in enumerate(stream):
        row = json.loads(line)
        index = seed % 8 // 2
        if row["seed"] != seed or row["profile"] != index:
            raise ValueError("Missing or reordered QA match")
        counters = profiles[index]
        counters["matches"] += 1
        counters["won"] += int(row["games"][0] == 3)
        count += 1
        for rally in row["result"]:
            if rally["winner"] is None:
                continue
            label = "serve" if rally["server"] == 0 else "receive"
            counters[label] += 1
            counters[label + "_won"] += int(rally["winner"] == 0)
            shots = strokes(rally)
            if shots is None:
                counters[label + "_ambiguous"] += 1
                continue
            counters[label + "_eligible"] += 1
            if shots:
                counters[f"{label}_stop_{len(shots)}_{shots[-1]}"] += 1
            counters[label + "_second"] += int(len(shots) >= 2)
            counters[label + "_third"] += int(len(shots) >= 3)
            counters[label + "_fourth"] += int(len(shots) >= 4)
    if not count or count % 8:
        raise ValueError("Incomplete set of scripted input patterns")
    return profiles


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("path", type=Path)
    with parser.parse_args().path.open() as stream:
        print(json.dumps(breakdown(stream), indent=2))
