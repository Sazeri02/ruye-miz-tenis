"""Audit the anonymous observations. Do not infer capture time from playback."""

import json
import math
from fractions import Fraction
from pathlib import Path

OBSERVATIONS = Path(__file__).resolve().parents[2] / "docs/reference/observations.json"
RADIUS_M = 0.02
HZ = 240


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


def sampling(data, speeds):
    """Constant-speed scales, not an extrapolated measured trajectory."""
    fps = next(
        r["marked_capture_fps"] for r in data["sources"] if r["view"] == "counter_loop"
    )
    result = {}
    for phase, state in speeds.items():
        speed, omega = state["speed_m_s"], state["spin_rad_s"]
        result[phase] = {
            "mm_per_tick": speed * 1000 / HZ,
            "deg_per_tick": math.degrees(omega) / HZ,
            "mm_per_marked_capture_sample": speed * 1000 / fps,
            "deg_per_marked_capture_sample": math.degrees(omega) / fps,
        }
    # Construct a worst-direction unit test. Both centres move normally toward
    # one another and would cross at mid-step without a collision response.
    closing = (
        speeds["incoming"]["speed_m_s"] + data["counter_loop"]["racket"]["speed_m_s"]
    )
    gap = closing / (2 * HZ)
    if gap <= RADIUS_M:
        raise ValueError("Fixture no longer crosses the contact slab within one tick")
    result["hypothetical_plane_test"] = {
        "closing_m_s": closing,
        "start_separation_m": gap,
        "unconstrained_end_separation_m": -gap,
        "first_touch_s": (gap - RADIUS_M) / closing,
    }
    return result


def windows(data):
    rates = {row["view"]: Fraction(str(row["encoded_fps"])) for row in data["sources"]}
    result = []
    for clip in data["review_windows"]:
        fps = rates[clip["view"]]
        span = Fraction(str(clip["end_s"])) - Fraction(str(clip["start_s"]))
        if span * fps + 1 != clip["frames"]:
            raise ValueError("Check inclusive frame count against presentation times")
        out = {"view": clip["view"], "mode": clip["mode"], "span_s": float(span)}
        previous = None
        for event in clip.get("stroke_windows", []):
            if clip["mode"] != "live":
                raise ValueError("Only use confirmed live footage for timing")
            a, b = event["first"], event["last"]
            if not 0 <= a < b < clip["frames"]:
                raise ValueError("Stroke outside window")
            if previous:
                c, d = previous
                if d >= a:
                    raise ValueError("Overlapping stroke phases")
                lo, hi = (a - d) / fps, (b - c) / fps
                out.setdefault("alternate_stroke_intervals", []).append(
                    {
                        "seconds": [float(lo), float(hi)],
                        "ticks": [math.floor(lo * HZ), math.ceil(hi * HZ)],
                    }
                )
            previous = a, b
        result.append(out)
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
    speeds = magnitudes(data["counter_loop"])
    return {
        "cadence": rows,
        "windows": windows(data),
        "author_annotation": speeds,
        "sampling": sampling(data, speeds),
    }


if __name__ == "__main__":
    print(
        json.dumps(
            audit(json.loads(OBSERVATIONS.read_text())), indent=2, allow_nan=False
        )
    )
