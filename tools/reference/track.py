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
    mask = cv2.bitwise_and(
        cv2.compare(gray, 135, cv2.CMP_GE), cv2.compare(delta, 30, cv2.CMP_GE)
    )
    n, _, stats, centers = cv2.connectedComponentsWithStats(mask)
    observations = []
    for k in range(1, n):
        _, _, w, h, area = stats[k]
        if not 0.12 * diameter**2 <= area <= 2 * diameter**2:
            continue
        if min(w, h) < 0.3 * diameter or max(w, h) > 2.5 * diameter:
            continue
        if area < 0.35 * w * h:
            continue
        x, y = centers[k]
        observations.append((float(x), float(y), int(w), int(h), int(area)))
    return observations


def refine_overlap(gray, observation, diameter):
    """Recover complete bright footprint where positive change saw only its leading edge."""
    x, y, w, h, area = observation
    r = int(np.ceil(2 * diameter))
    left, top = round(x) - r, round(y) - r
    if (
        left < 0
        or top < 0
        or left + 2 * r >= gray.shape[1]
        or top + 2 * r >= gray.shape[0]
    ):
        return None
    crop = gray[top : top + 2 * r + 1, left : left + 2 * r + 1]
    n, labels, stats, centers = cv2.connectedComponentsWithStats(
        cv2.compare(crop, 135, cv2.CMP_GE)
    )
    # Reject if the change touches e.g. an extended white table line.
    k = labels[r, r]
    if not k or n < 2:
        return None
    u, v, bw, bh, count = map(int, stats[k])
    if not (0 < u and 0 < v and u + bw <= 2 * r and v + bh <= 2 * r):
        return None
    if not (
        area < count
        and 0.35 * diameter**2 <= count <= 1.45 * diameter**2
        and max(bw, bh) <= 1.55 * diameter
        and min(bw, bh) >= 0.5 * diameter
        and w <= bw
        and h <= bh
        and count >= 0.45 * bw * bh
    ):
        return None
    cx, cy = centers[k] + [left, top]
    if np.hypot(cx - x, cy - y) > 0.55 * diameter:
        return None
    return float(cx), float(cy), bw, bh, count


def repair_split(gray, previous, pair, diameter):
    """Return a joint observation only across an already bright static stripe."""
    a, b = pair
    # Halves must be narrow in the direction separating them, with similar area.
    axis = int(abs(a[1] - b[1]) > abs(a[0] - b[0]))
    if (
        max(a[2 + axis], b[2 + axis]) > 0.55 * diameter
        or abs(a[1 - axis] - b[1 - axis]) > 0.3 * diameter
        or min(a[4], b[4]) < 0.45 * max(a[4], b[4])
    ):
        return None
    a, b = sorted((a, b), key=lambda pt: pt[axis])
    lo = round(a[axis] + (a[2 + axis] - 1) / 2) + 1
    hi = round(b[axis] - (b[2 + axis] - 1) / 2)
    if not 1 <= hi - lo <= 0.6 * diameter:
        return None
    mid = round((a[1 - axis] + b[1 - axis]) / 2)
    extent = round(diameter)
    u, v = (mid, (lo + hi) // 2) if axis else ((lo + hi) // 2, mid)
    if not (
        extent <= u < gray.shape[1] - extent and extent <= v < gray.shape[0] - extent
    ):
        return None
    # Require continuity past the footprint in both frames, not just a bright gap.
    for img in [previous, gray]:
        plane = img.T if axis else img
        stripe = plane[mid - extent : mid + extent + 1, lo:hi]
        if np.min(stripe) < 135:
            return None
    center = [(a[i] + b[i]) / 2 for i in (0, 1)]
    spans = [max(a[i], b[i]) for i in (2, 3)]
    spans[axis] = a[2 + axis] + b[2 + axis] + hi - lo
    if not all(0.6 * diameter <= span <= 1.45 * diameter for span in spans):
        return None
    return *center, *spans, a[4] + b[4]


def streaks(gray, previous, diameter):
    """Detect elongated positive changes with compact transverse spread."""
    delta = cv2.subtract(gray, previous)
    mask = cv2.bitwise_and(
        cv2.compare(delta, 35, cv2.CMP_GE), cv2.compare(gray, 85, cv2.CMP_GE)
    )
    n, labels, stats, _ = cv2.connectedComponentsWithStats(mask)
    result = []
    for k in range(1, n):
        x, y, w, h, area = map(int, stats[k])
        if not (
            0.55 * diameter**2 <= area <= 4 * diameter**2
            and diameter <= max(w, h) <= 4.5 * diameter
            and min(w, h) >= 0.35 * diameter
        ):
            continue
        if x == 0 or y == 0 or x + w >= gray.shape[1] or y + h >= gray.shape[0]:
            continue
        v, u = np.nonzero(labels[y : y + h, x : x + w] == k)
        xy = np.column_stack([u + x, v + y])
        weights = delta[v + y, u + x].astype(float)
        center = np.average(xy, axis=0, weights=weights)
        vectors = xy - center
        spread = np.sqrt(
            np.maximum(
                0, np.linalg.eigvalsh((vectors.T * weights) @ vectors / weights.sum())
            )
        )
        minor, major = spread / diameter
        if 0.12 <= minor <= 0.38 and 0.45 <= major <= 1.2 and major >= 1.8 * minor:
            result.append((*center, w, h, area))
    return result


def gate(history, pts, found, diameter):
    """Return measurements only. Consecutive pairs predict a gate, never a coordinate."""
    (ta, a), (tb, b) = history
    dt = float((pts - tb) / (tb - ta))
    expected = np.asarray(b) + (np.asarray(b) - a) * dt
    inside = [pt for pt in found if np.linalg.norm(expected - pt[:2]) <= diameter]
    return inside[0] if len(inside) == 1 else None


def track(path, start, stop, diameter, blur=False, continuity=False):
    if start < 0 or stop <= start or not 2 <= diameter <= 100:
        raise ValueError("Check inclusive frame range and expected diameter")
    previous = small = None
    history = []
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
            elif change >= 18 and fraction >= 0.35:
                state = "cut"
            else:
                found = candidates(gray, previous, diameter)
                state = (
                    "missing"
                    if not found
                    else "candidate"
                    if len(found) == 1
                    else "ambiguous"
                )
            fields = found[0] if state == "candidate" else ("",) * 5
            if state == "candidate":
                full = refine_overlap(gray, fields, diameter)
                if full is not None:
                    fields, state = full, "overlap"
            if len(found) == 2:
                repaired = repair_split(gray, previous, found, diameter)
                if repaired is not None:
                    fields, state = repaired, "split"
            if blur and state == "missing":
                found = streaks(gray, previous, diameter)
                if len(found) == 1:
                    fields, state = found[0], "streak"
                elif found:
                    state = "ambiguous"
            if continuity:
                if history and pts - history[-1][0] > 0.125:
                    history = []
                    fields, state = ("",) * 5, "gap"
                if state == "ambiguous" and len(history) == 2:
                    selected = gate(history, pts, found, diameter)
                    if selected is not None:
                        fields, state = selected, "gated"
                elif (
                    fields[0] != ""
                    and len(history) == 2
                    and gate(history, pts, [fields], diameter) is None
                ):
                    fields, state = ("",) * 5, "discontinuity"
                if fields[0] != "":
                    history = [*history[-1:], (pts, fields[:2])]
                else:
                    history = []
            thin = int(min(fields[2:4]) == 1) if fields[0] != "" else None
            yield i, seconds(pts - first), state, len(found), *fields, thin
            previous = gray
            if i == stop:
                return
    raise ValueError("Range exceeds decoded video")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("video", type=Path)
    parser.add_argument("start", type=int, help="First zero-based frame, inclusive")
    parser.add_argument("stop", type=int, help="Final frame, inclusive")
    scale = parser.add_mutually_exclusive_group(required=True)
    scale.add_argument("--diameter", type=float, help="Apparent diameter in pixels")
    scale.add_argument(
        "--broadside-px",
        type=float,
        help="Projected length of a 2.74 m long edge in pixels, broadside only",
    )
    parser.add_argument(
        "--blur",
        action="store_true",
        help="Also report lower-confidence elongated changes",
    )
    parser.add_argument(
        "--continuity",
        action="store_true",
        help="Rank multiple candidates over short continuous flights",
    )
    args = parser.parse_args()
    if args.broadside_px is not None:
        args.diameter = args.broadside_px * 0.04 / 2.74
    writer = csv.writer(sys.stdout, lineterminator="\n")
    writer.writerow(
        ["frame", "elapsed_s", "state", "count", "u", "v", "w", "h", "area", "thin"]
    )
    writer.writerows(
        track(
            args.video, args.start, args.stop, args.diameter, args.blur, args.continuity
        )
    )
