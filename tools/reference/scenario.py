"""Audit the anonymous observations. Do not infer capture time from playback."""

import json
from pathlib import Path

OBSERVATIONS = Path(__file__).resolve().parents[2] / "docs/reference/observations.json"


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
    return {"cadence": rows}


if __name__ == "__main__":
    print(
        json.dumps(
            audit(json.loads(OBSERVATIONS.read_text())), indent=2, allow_nan=False
        )
    )
