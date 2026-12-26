"""Sequential video analysis. Only numeric observations go to stdout."""

import argparse
import csv
import json
import sys
from collections import Counter
from fractions import Fraction
from pathlib import Path

import av
import cv2
import numpy as np


def ratio(value):
    return str(Fraction(value)) if value is not None else None


def seconds(value):
    return round(float(value), 9) if value is not None else None


def frames(container, stream):
    dimensions = (stream.codec_context.width, stream.codec_context.height)
    previous = None
    for index, frame in enumerate(container.decode(stream)):
        if frame.pts is None:
            raise ValueError(f"Missing presentation timestamp at frame {index}")
        pts = frame.pts * frame.time_base
        if previous is not None and pts <= previous:
            raise ValueError(f"Non-increasing presentation time at frame {index}")
        previous = pts
        if (frame.width, frame.height) != dimensions:
            raise ValueError("Resolution switch requires separate calibration")
        yield index, pts, frame


def measures(gray, previous):
    """Screen-space change and distribution. Motion can include camera movement."""
    small = cv2.resize(gray, (160, 90), interpolation=cv2.INTER_AREA)
    if previous is None:
        change, fraction = None, None
    else:
        diff = cv2.absdiff(small, previous)
        change = round(cv2.mean(diff)[0], 3)
        fraction = round(np.count_nonzero(diff >= 24) / diff.size, 5)
    histogram = cv2.calcHist([small], [0], None, [256], [0, 256]).ravel().cumsum()
    levels = np.searchsorted(histogram, small.size * np.array([0.05, 0.5, 0.95]))
    return small, change, fraction, [int(v) for v in levels]


def scan(path, detail=False):
    writer = csv.writer(sys.stdout, lineterminator="\n") if detail else None
    if writer:
        writer.writerow(
            [
                "frame",
                "pts",
                "time_base",
                "elapsed_s",
                "delta_s",
                "mean_abs_delta",
                "changed_fraction",
                "gray05",
                "gray50",
                "gray95",
                "cut_candidate",
            ]
        )
    with av.open(str(path)) as container:
        stream = container.streams.video[0]
        stream.codec_context.thread_type = "AUTO"
        meta = {
            "width": stream.codec_context.width,
            "height": stream.codec_context.height,
            "sample_aspect_ratio": ratio(stream.sample_aspect_ratio or None),
            "time_base": ratio(stream.time_base),
            "average_fps": ratio(stream.average_rate),
            "stream_frames": stream.frames or None,
            "stream_start_pts": stream.start_time,
            "stream_duration_s": seconds(stream.duration * stream.time_base)
            if stream.duration is not None
            else None,
            "container_duration_s": seconds(Fraction(container.duration, av.time_base))
            if container.duration is not None
            else None,
        }
        previous = last = None
        intervals = Counter()
        cuts = []
        duplicates = 0
        for i, t, frame in frames(container, stream):
            if i == 0:
                first = t
            delta = t - last if last is not None else None
            if delta is not None:
                intervals[delta] += 1
            last = t
            small, change, fraction, levels = measures(
                frame.to_ndarray(format="gray"), previous
            )
            cut = change is not None and change >= 18 and fraction >= 0.35
            if cut:
                cuts.append(i)
            if change == 0 and np.array_equal(previous, small):
                duplicates += 1
            previous = small
            if writer:
                writer.writerow(
                    [
                        i,
                        frame.pts,
                        ratio(frame.time_base),
                        seconds(t - first),
                        seconds(delta),
                        change,
                        fraction,
                        *levels,
                        int(cut),
                    ]
                )
        if last is None:
            raise ValueError("No decodable video frames")
        end = last + frame.duration * frame.time_base if frame.duration else None
        meta.update(
            decoded_frames=i + 1,
            first_pts_s=seconds(first),
            last_pts_s=seconds(last),
            decoded_span_s=seconds(last - first),
            decoded_duration_s=seconds(end - first) if end is not None else None,
            delta_s_counts={ratio(dt): n for dt, n in sorted(intervals.items())},
            repeated_thumbnails=duplicates,
            cut_candidates=cuts,
        )
        if stream.frames and stream.frames != i + 1:
            raise ValueError(f"Decoded {i + 1} frames, stream declares {stream.frames}")
        return meta


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("video", type=Path)
    parser.add_argument(
        "--frames", action="store_true", help="CSV per frame instead of JSON"
    )
    args = parser.parse_args()
    metadata = scan(args.video, args.frames)
    if not args.frames:
        print(json.dumps(metadata, indent=2, allow_nan=False))


if __name__ == "__main__":
    main()
