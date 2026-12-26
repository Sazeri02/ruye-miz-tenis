"""Estimate broadside table framing from local cool-court game captures."""

import argparse
import json
import re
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
        or abs(shrink[0] - shrink[1]) > 0.055
    ):
        return None
    return near_left, near_right, y0 + top, y0 + bottom, far_right - far_left


def floor_wedge(image):
    """Specific regression cue for the blue court on the wide retreat route."""
    h, w = image.shape[:2]
    navy = (image[:, :, 0].astype(np.int16) - image[:, :, 2] > 19) & (
        image[:, :, 1] < 45
    )
    patch = navy[round(0.36 * h) : round(0.62 * h), round(0.775 * w) : round(0.95 * w)]
    if not patch.size or patch.mean() < 0.8:
        return False
    crop = navy[round(0.48 * h) : round(0.91 * h), round(0.48 * w) : round(0.95 * w)]
    edges = cv2.Canny(crop.astype(np.uint8) * 255, 80, 180)
    lines = cv2.HoughLinesP(
        edges,
        1,
        np.pi / 180,
        max(1, round(0.08 * w)),
        minLineLength=w * 0.14,
        maxLineGap=w * 0.01,
    )
    return lines is not None and any(
        x1 > x0 and 0.55 < (y1 - y0) * w / ((x1 - x0) * h) < 0.95
        for x0, y0, x1, y1 in lines.reshape(-1, 4).tolist()
    )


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
                "possible_floor_occlusion": floor_wedge(image),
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


def read_image(file):
    data = np.fromfile(file, dtype=np.uint8)
    if not data.size:
        raise ValueError("Empty capture")
    image = cv2.imdecode(data, cv2.IMREAD_COLOR)
    if image is None:
        raise ValueError("Unreadable capture")
    return image


def sequence(manifest):
    """Compare frames using the 240 Hz tick of the last canvas presentation."""
    frames = json.loads(manifest.read_text(encoding="utf-8"))
    if not isinstance(frames, list) or len(frames) < 2:
        raise ValueError("Need at least two frames")
    results = []
    prior_step = prior_tick = prior_presented = -1
    shape = None
    for frame in frames:
        if not isinstance(frame, dict):
            raise TypeError("Invalid manifest record")
        step, tick, shown = (frame.get(k) for k in ("step", "tick", "presented"))
        if not (
            all(type(n) is int for n in (step, tick, shown))
            and step > prior_step
            and tick > prior_tick
            and prior_presented < shown <= tick
        ):
            raise ValueError("Stale or inconsistent clock")
        name = frame.get("name")
        if not isinstance(name, str) or not re.fullmatch(r"frame-\d+\.png", name):
            raise ValueError("Invalid frame name")
        path = manifest.parent / name
        if path.is_symlink() or name != f"frame-{step:02d}.png":
            raise ValueError("Unexpected frame path")
        image = read_image(path)
        if shape is not None and shape != image.shape:
            raise ValueError("Inconsistent capture size")
        shape = image.shape
        row = measure(image)
        if row["status"] != "candidate":
            return {"status": row["status"], "step": step}
        row.update(presented=shown, lag_ticks=tick - shown)
        if results:
            row["width_rate"] = (
                (row["width"] - results[-1]["width"]) * 240 / (shown - prior_presented)
            )
        results.append(row)
        prior_step, prior_tick, prior_presented = step, tick, shown
    return {
        "status": "measured",
        "possible_floor_occlusion_ticks": [
            row["presented"] for row in results if row["possible_floor_occlusion"]
        ],
        "max_lag_ticks": max(row["lag_ticks"] for row in results),
        "max_center_error": max(abs(row["center"] - 0.5) for row in results),
        "width_change": results[-1]["width"] - results[0]["width"],
        "frames": results,
    }


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--sequence", type=Path)
    p.add_argument("captures", type=Path, nargs="*")
    args = p.parse_args()
    if bool(args.sequence) == bool(args.captures):
        p.error("Supply a sequence manifest or individual captures")
    if args.sequence:
        results = sequence(args.sequence)
    else:
        results = [measure(read_image(file)) for file in args.captures]
    print(json.dumps(results, indent=2, allow_nan=False))


if __name__ == "__main__":
    main()
