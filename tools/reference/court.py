"""Retrieve stationary court views by testing a reviewed table perimeter."""

import argparse
import csv
import json
import sys
from pathlib import Path

import av
import cv2
import numpy as np
from analyze import frames, seconds
from calibrate import pixel_array


def perimeter(data):
    corners = pixel_array(data["corners"], 4)
    width, height = data["size"]
    contour = corners.astype("float32")
    if (
        not cv2.isContourConvex(contour)
        or cv2.contourArea(contour, oriented=True) >= -100
    ):
        raise ValueError("Expected convex table NL, NR, FR, FL")
    probes = []
    for a, b in zip(corners, np.roll(corners, -1, axis=0), strict=True):
        tangent = b - a
        length = np.linalg.norm(tangent)
        if length < 24:
            raise ValueError("Table too small to resolve a sideline")
        normal = np.array([tangent[1], -tangent[0]]) / length
        centers = a + np.linspace(0.08, 0.92, 48)[:, None] * tangent
        probes.append(centers[:, None, :] + np.array([-3, 3])[:, None] * normal)
    probes = np.rint(probes).astype(int)
    if (probes < 0).any() or (probes >= [width, height]).any():
        raise ValueError("Perimeter outside frame")
    return probes[..., 1], probes[..., 0]


def score(rgb, probes):
    pairs = rgb[probes].astype(np.int16)
    contrast = np.max(np.abs(pairs[:, :, 1] - pairs[:, :, 0]), axis=-1)
    return np.mean(contrast >= 20, axis=1)


def patches(data):
    """Use equal table-plane area per sample, staying clear of stripes and the net."""
    corners = pixel_array(data["corners"], 4)
    source = np.array([[-1, 1], [1, 1], [1, -1], [-1, -1]], np.float32)
    transform = cv2.getPerspectiveTransform(source, corners.astype(np.float32))
    grid = np.stack(
        np.meshgrid(np.linspace(0.17, 0.80, 9), np.linspace(0.41, 0.83, 7)), axis=-1
    )
    xy = np.array([grid.reshape(-1, 2) * sign for sign in source])
    probes = np.rint(cv2.perspectiveTransform(xy, transform)).astype(int)
    if (probes < 0).any() or (probes >= data["size"]).any():
        raise ValueError("Patch outside frame")
    return probes[..., 1], probes[..., 0]


def chroma(rgb):
    # Ratio of encoded values cancels a uniform gain before clipping.
    return rgb / np.maximum(1.0, rgb.sum(axis=-1, keepdims=True))


def appearance(rgb, probes, anchor):
    surface = np.median(rgb[probes], axis=1)
    valid = np.ones(4, dtype=bool)
    if anchor is not None:
        valid = np.max(np.abs(chroma(surface) - chroma(anchor)), axis=1) <= 0.08
    count = int(valid.sum())
    if count < 3:
        return (None,) * 3, count, (None,) * 6
    median = np.median(surface[valid], axis=0)
    # Weighted display-code proxy, independent of the source codec's YUV matrix.
    levels = surface @ [0.2126, 0.7152, 0.0722]
    visible = levels[valid]
    levels = [
        round(value, 2) if mask else None
        for value, mask in zip(levels, valid, strict=True)
    ]
    return (
        median,
        count if anchor is not None else None,
        (*levels, round(np.ptp(visible), 2), round(np.median(visible), 2)),
    )


def scan(path, annotation):
    probes = perimeter(annotation)
    grid = patches(annotation)
    anchor = annotation.get("surface_rgb")
    if anchor is not None:
        anchor = np.asarray(anchor, dtype=float)
        if (
            anchor.shape != (3,)
            or not np.isfinite(anchor).all()
            or anchor.min() < 0
            or anchor.max() > 255
            or anchor.sum() < 30
        ):
            raise ValueError("Expected a visible RGB reference in [0,255]")
    with av.open(str(path)) as container:
        stream = container.streams.video[0]
        stream.codec_context.thread_type = "AUTO"
        if [stream.codec_context.width, stream.codec_context.height] != annotation[
            "size"
        ]:
            raise ValueError("Annotation resolution mismatch")
        for i, t, frame in frames(container, stream):
            if i == 0:
                start = t
            rgb = frame.to_ndarray(format="rgb24")
            strength = score(rgb, probes)
            median, supported, levels = appearance(rgb, grid, anchor)
            match = np.count_nonzero(strength >= 0.6) >= 3 and (
                supported is None or supported >= 3
            )
            if not match:
                median, levels = (None,) * 3, (None,) * 6
            yield (
                i,
                seconds(t - start),
                *np.round(strength, 4),
                *median,
                supported,
                *levels,
                int(match),
            )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("video", type=Path)
    parser.add_argument("annotation", type=Path)
    args = parser.parse_args()
    writer = csv.writer(sys.stdout, lineterminator="\n")
    writer.writerow(
        [
            "frame",
            "elapsed_s",
            "near",
            "right",
            "far",
            "left",
            "r",
            "g",
            "b",
            "supported",
            "nl",
            "nr",
            "fr",
            "fl",
            "spread",
            "mid",
            "match",
        ]
    )
    writer.writerows(scan(args.video, json.loads(args.annotation.read_text())))
