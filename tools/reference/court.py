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


def scan(path, annotation):
    probes = perimeter(annotation)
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
            strength = score(frame.to_ndarray(format="rgb24"), probes)
            match = np.count_nonzero(strength >= 0.6) >= 3
            yield i, seconds(t - start), *np.round(strength, 4), int(match)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("video", type=Path)
    parser.add_argument("annotation", type=Path)
    args = parser.parse_args()
    writer = csv.writer(sys.stdout, lineterminator="\n")
    writer.writerow(["frame", "elapsed_s", "near", "right", "far", "left", "match"])
    writer.writerows(scan(args.video, json.loads(args.annotation.read_text())))
