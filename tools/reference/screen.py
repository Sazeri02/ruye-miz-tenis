"""Estimate broadside table framing from local cool-court game captures."""

import argparse
import json
from pathlib import Path

import cv2
import numpy as np


def bounds(image, paint, x, y, width, height):
    """Recover the painted boundary with row support, excluding feet and braces."""
    margin = max(7, round(width * 0.03))
    x0, x1 = max(0, x - margin), min(image.shape[1], x + width + margin)
    y0, y1 = max(0, y - 2 * margin), min(image.shape[0], y + height + 2 * margin)
    roi = image[y0:y1, x0:x1].astype(float)
    # Pale anti-aliased edge pixels are retained with the blue fill.
    mask = (paint[y0:y1, x0:x1] > 0) | (
        (roi[:, :, 0] > 125) & (roi[:, :, 1] > 105) & (roi[:, :, 2] > 70)
    )
    _, labels, stats, _ = cv2.connectedComponentsWithStats(mask.astype(np.uint8))
    if len(stats) <= 1:
        return None
    mask = np.isin(
        labels, 1 + np.flatnonzero(stats[1:, cv2.CC_STAT_AREA] > width * height * 0.1)
    )
    support = mask.sum(axis=1)
    rows = np.flatnonzero(support >= 0.6 * width)
    rows = max(np.split(rows, np.where(np.diff(rows) > 1)[0] + 1), key=len)
    if len(rows) < 8:
        return None
    top, bottom = rows[0], rows[-1] + 1
    subset = rows[(rows > top + 1) & (rows < bottom - 2)]
    left = mask[subset].argmax(axis=1)
    right = mask.shape[1] - mask[subset, ::-1].argmax(axis=1)
    at = bottom - 0.5

    def edge(u):
        fit = np.polyfit(subset, u, 1)
        keep = abs(np.polyval(fit, subset) - u) < max(2, width * 0.01)
        if np.count_nonzero(keep) < 0.7 * len(u):
            return None
        poly = np.polyfit(subset[keep], u[keep], 1)
        return float(x0 + np.polyval(poly, at)), float(x0 + np.polyval(poly, top + 0.5))

    l, r = edge(left), edge(right)
    if l is None or r is None:
        return None
    near_left, far_left = l
    near_right, far_right = r
    # A broadcast long edge near the camera must expand on both sides.
    shrink = [(far_left - near_left) / width, (near_right - far_right) / width]
    if (
        not all(0.008 < value < 0.16 for value in shrink)
        or abs(shrink[0] - shrink[1]) > 0.04
    ):
        return None
    return near_left, near_right, y0 + top, y0 + bottom, far_right - far_left


def measure(image):
    h, w = image.shape[:2]
    if w / h < 1.35:
        return {"status": "other_aspect"}
    hsv = cv2.cvtColor(image, cv2.COLOR_BGR2HSV)
    paint = cv2.inRange(hsv, (90, 160, 95), (117, 255, 255))
    size = max(3, round(w * 0.008)) | 1
    filled = cv2.morphologyEx(paint, cv2.MORPH_CLOSE, np.ones((size, size), np.uint8))
    contours, _ = cv2.findContours(filled, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    options = []
    for c in contours:
        x, y, width, height = cv2.boundingRect(c)
        if not (
            0.10 * w <= width <= 0.7 * w
            and 0.05 * h <= height <= 0.4 * h
            and width >= 2 * height
        ):
            continue
        if (
            abs((x + width / 2) / w - 0.5) > 0.1
            or abs((y + height / 2) / h - 0.6) > 0.15
        ):
            continue
        if cv2.contourArea(c) < 0.72 * width * height:
            continue
        outline = bounds(image, paint, x, y, width, height)
        if outline is None:
            continue
        left, right, top, bottom, far_width = outline
        options.append(
            {
                "status": "candidate",
                "width": (right - left) / w,
                "far_width": far_width / w,
                "top": float(top / h),
                "bottom": float(bottom / h),
                "center": (left + right) / (2 * w),
            }
        )
    if len(options) != 1:
        return {"status": "ambiguous" if options else "missing"}
    return options[0]


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("captures", type=Path, nargs="+")
    args = p.parse_args()
    results = []
    for file in args.captures:
        image = cv2.imdecode(np.fromfile(file, dtype=np.uint8), cv2.IMREAD_COLOR)
        if image is None:
            raise ValueError("Unreadable capture")
        results.append(measure(image))
    print(json.dumps(results, indent=2, allow_nan=False))


if __name__ == "__main__":
    main()
