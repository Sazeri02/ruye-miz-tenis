"""Audit the anonymous observations. Do not infer capture time from playback."""

import json
import math
from pathlib import Path

OBSERVATIONS = Path(__file__).resolve().parents[2] / "docs/reference/observations.json"
RADIUS_M = 0.02


def magnitudes(scenario):
    if (
        scenario["provenance"] != "author_annotation"
        or scenario["angle_convention"] is not None
        or scenario["spin_axes"] is not None
    ):
        raise ValueError(
            "Review angle and spin conventions before interpreting a new scenario"
        )
    result = {}
    for phase in ("incoming", "outgoing"):
        caption = scenario[phase]
        speed, rpm = caption["speed_m_s"], caption["spin_rpm"]
        if not 0 < speed < math.inf or not 0 <= rpm < math.inf:
            raise ValueError(
                "Expected finite nonnegative magnitudes with positive speed"
            )
        omega = rpm * math.tau / 60
        result[phase] = {
            "speed_m_s": speed,
            "spin_rad_s": omega,
            "equator_m_s": omega * RADIUS_M,
            "spin_parameter": omega * RADIUS_M / speed,
        }
    return result


def audit(data):
    rows = []
    for item in data["sources"]:
        fps = item["encoded_fps"]
        duration = item["duration_s"]
        frames = item["frames"]
        if (
            type(frames) is not int
            or frames <= 0
            or not 0 < fps < 10000
            or not 0 < duration < 1e6
        ):
            raise ValueError("Invalid source metadata")
        diff = frames / fps - duration
        if abs(diff) > 0.005:
            raise ValueError(
                "Nominal frame count disagrees with reported centisecond duration"
            )
        rows.append(
            {"view": item["view"], "duration_residual_ms": round(diff * 1000, 6)}
        )
    return {"cadence": rows, "author_annotation": magnitudes(data["counter_loop"])}


if __name__ == "__main__":
    print(
        json.dumps(
            audit(json.loads(OBSERVATIONS.read_text())), indent=2, allow_nan=False
        )
    )
