"""Conservative bright moving-ball candidates for a reviewed, stationary shot."""

import argparse
import csv
import sys
from pathlib import Path

import av
import cv2
import numpy as np

from analyze import frames, measures, seconds


def candidates(gray, previous, diameter):
    # Positive temporal contrast suppresses static lines and departing ghosts.
    delta = cv2.subtract(gray, previous)
    mask = cv2.bitwise_and(cv2.compare(gray, 135, cv2.CMP_GE),
                           cv2.compare(delta, 30, cv2.CMP_GE))
    n, _, stats, centers = cv2.connectedComponentsWithStats(mask)
    observations = []
    for k in range(1, n):
        _, _, w, h, area = stats[k]
        if not .12 * diameter**2 <= area <= 2 * diameter**2:
            continue
        if min(w, h) < .3 * diameter or max(w, h) > 2.5 * diameter:
            continue
        if area < .35*w*h:
            continue
        x, y = centers[k]
        observations.append((float(x), float(y), int(w), int(h), int(area)))
    return observations


def track(path, start, stop, diameter):
    if start < 0 or stop <= start or not 2 <= diameter <= 100:
        raise ValueError("Check inclusive frame range and expected diameter")
    previous = small = None
    with av.open(str(path)) as container:
        stream = container.streams.video[0]
        for i, pts, frame in frames(container, stream):
            if i == 0:
                first = pts
            if i < start:
                continue
            gray = frame.to_ndarray(format="gray")
            small, change, fraction, _ = measures(gray, small)
            found = []
            if previous is None:
                state = "initial"
            elif change >= 18 and fraction >= .35:
                state = "cut"
            else:
                found = candidates(gray, previous, diameter)
                state = "missing" if not found else "candidate" if len(found) == 1 else "ambiguous"
            fields = found[0] if state == "candidate" else ("",) * 5
            yield i, seconds(pts-first), state, len(found), *fields
            previous = gray
            if i == stop:
                return
    raise ValueError("Range exceeds decoded video")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("video", type=Path)
    parser.add_argument("start", type=int, help="First zero-based frame, inclusive")
    parser.add_argument("stop", type=int, help="Final frame, inclusive")
    parser.add_argument("--diameter", type=float, required=True, help="Apparent diameter in pixels")
    args = parser.parse_args()
    writer = csv.writer(sys.stdout, lineterminator="\n")
    writer.writerow(["frame", "elapsed_s", "state", "count", "u", "v", "w", "h", "area"])
    writer.writerows(track(args.video, args.start, args.stop, args.diameter))
