"""Join one reviewed flight to the numeric CSV from tools/reference/analyze.py."""

import argparse
import csv
from fractions import Fraction
import json
import math
import sys


def numbers(values, count):
    if len(values) != count or not all(
        type(x) in (float, int) and math.isfinite(x) for x in values
    ):
        raise ValueError("Expected a finite numeric vector of length " + str(count))
    return values


def convert(rows, camera, review):
    if review["clock"] != "real-time":
        raise ValueError("Replay and freeze time cannot be treated as real time")
    output = [
        *numbers(camera["size"], 2),
        *numbers([camera["vertical_fov_deg"]], 1),
        *numbers(camera["matrix_world_column_major"], 16),
        *numbers(review["position_m"], 3),
        *numbers(review["velocity_m_s"], 3),
        *numbers(review["spin_rad_s"], 3),
        *numbers([review["drag"], review["lift_slope"]], 2),
    ]
    start = review["launch_frame"]
    track = review["observations"]
    if type(start) is not int or start < 0 or not track:
        raise ValueError("Expected launch frame and observations")
    next_frame = start
    for sample in track:
        frame, _, _, bound = numbers(sample, 4)
        if type(frame) is not int or frame < next_frame or bound <= 0:
            raise ValueError("Expected ordered unique frame indices and positive bounds")
        next_frame = frame + 1

    # Inspect even unobserved frames. A cut in an occlusion invalidates
    # this static camera hypothesis. Do not bridge an incomplete scan.
    expected = start
    index = 0
    previous = None
    for row in rows:
        frame = int(row["frame"])
        if frame < start and previous is None:
            continue
        base = Fraction(row["time_base"])
        time = int(row["pts"]) * base
        if frame != expected or base <= 0 or (previous is not None and time <= previous):
            raise ValueError("Missing or unordered frames or timestamps")
        if frame == start:
            origin = time
        elif row["cut_candidate"] != "0":
            raise ValueError("Review the cut and split the flight")
        previous = time
        expected += 1
        if frame == track[index][0]:
            output.extend([float(time - origin), *track[index][1:]])
            index += 1
            if index == len(track):
                return output
    raise ValueError("Scan ends before last observation")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("camera", type=argparse.FileType("r"))
    parser.add_argument("review", type=argparse.FileType("r"))
    args = parser.parse_args()
    try:
        print(*convert(csv.DictReader(sys.stdin), json.load(args.camera), json.load(args.review)))
    except (KeyError, ValueError, TypeError, OverflowError, ZeroDivisionError) as error:
        parser.error(str(error))
