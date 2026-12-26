"""Fit an SI table and centred pinhole camera to a single stable shot."""

import argparse
import json
from pathlib import Path

import cv2
import numpy as np
from scipy.optimize import least_squares

# Contract v1. Near left, near right, far right, far left.
CORNERS = np.array(
    [
        [-0.7625, 0.76, 1.37],
        [0.7625, 0.76, 1.37],
        [0.7625, 0.76, -1.37],
        [-0.7625, 0.76, -1.37],
    ]
)
# Check the net tape directly above the two sidelines, not the posts.
TAPE = np.array([[-0.7625, 0.9125, 0], [0.7625, 0.9125, 0]])


def intrinsics(size, f):
    w, h = size
    return np.array([[f, 0.0, w / 2], [0.0, f, h / 2], [0.0, 0.0, 1.0]])


def project(world, size, params):
    rotation, translation, log_f = params[:3], params[3:6], params[-1]
    return cv2.projectPoints(
        world, rotation, translation, intrinsics(size, np.exp(log_f)), None
    )[0][:, 0, :]


def geometry(size, params):
    rotation = cv2.Rodrigues(params[:3])[0]
    position = -rotation.T @ params[3:6]
    fov = np.degrees(2 * np.arctan(0.5 * size[1] / np.exp(params[-1])))
    # OpenCV camera axes right/down/forward to Three right/up/back.
    matrix = np.eye(4)
    matrix[:3, :3] = rotation.T @ np.diag([1.0, -1.0, -1.0])
    matrix[:3, 3] = position
    return position, fov, matrix


def fit(size, points, seed=None):
    if seed is None:
        f = float(size[0])
        ok, rotation, translation = cv2.solvePnP(
            CORNERS, points, intrinsics(size, f), None
        )
        if not ok:
            raise ValueError("Pose initialization failed")
        seed = np.r_[rotation.ravel(), translation.ravel(), np.log(f)]
    lower = [-np.inf] * 6 + [np.log(size[1] / 4)]
    upper = [np.inf] * 6 + [np.log(size[1] * 50)]
    fit_result = least_squares(
        lambda p: (project(CORNERS, size, p) - points).ravel(),
        seed,
        bounds=(lower, upper),
        max_nfev=200,
    )
    params = fit_result.x
    camera_pts = CORNERS @ cv2.Rodrigues(params[:3])[0].T + params[3:6]
    if (
        not fit_result.success
        or fit_result.active_mask[-1]
        or np.any(camera_pts[:, 2] <= 0)
        or geometry(size, params)[0][1] <= 0.76
        or np.linalg.matrix_rank(fit_result.jac) < 7
    ):
        raise ValueError("Ambiguous or nonphysical camera fit")
    return params


def pixel_array(raw, n):
    pts = np.asarray(raw, dtype=np.float64)
    if pts.shape != (n, 2) or not np.isfinite(pts).all():
        raise ValueError(f"Expected {n} finite pixel pairs")
    return pts


def calibrate(data, samples):
    size = np.asarray(data["size"], dtype=float)
    if size.shape != (2,) or not np.isfinite(size).all() or size.min() <= 0:
        raise ValueError("Invalid image dimensions")
    points = pixel_array(data["corners"], 4)
    contour = points.astype(np.float32)
    if (
        not cv2.isContourConvex(contour)
        or cv2.contourArea(contour, oriented=True) >= -25
    ):
        raise ValueError("Expected a resolved convex table ordered NL, NR, FR, FL")
    error = float(data["pixel_bound"])
    if not (0 < error <= 50 and 16 <= samples <= 4096):
        raise ValueError("Check pixel bound and sample count")
    params = fit(size, points)
    position, fov, matrix = geometry(size, params)
    tape = project(TAPE, size, params)
    residuals = np.linalg.norm(points - project(CORNERS, size, params), axis=1)
    rng = np.random.default_rng(22)
    trials = []
    for _ in range(samples):
        perturbed = points + rng.uniform(-error, error, size=points.shape)
        try:
            p = fit(size, perturbed, params)
        except (ValueError, cv2.error):
            continue
        pos, angle, _ = geometry(size, p)
        trials.append(np.r_[pos, angle])
    if len(trials) < 0.9 * samples:
        raise ValueError("Unstable corner perturbations")
    out = {
        "size": size.tolist(),
        "position_m": position.tolist(),
        "vertical_fov_deg": float(fov),
        "matrix_world_column_major": matrix.flatten(order="F").tolist(),
        "corner_rms_px": float(np.sqrt(np.mean(residuals**2))),
        "corner_max_px": float(max(residuals)),
        "net_top_at_sidelines_px": tape.tolist(),
        "sensitivity": {
            "uniform_pixel_bound": error,
            "samples": samples,
            "valid": len(trials),
            "xyz_m_vfov_deg_p05_p95": np.percentile(trials, [5, 95], axis=0).tolist(),
        },
    }
    if "net" in data:
        independent = pixel_array(data["net"], 2)
        out["net_errors_px"] = np.linalg.norm(tape - independent, axis=1).tolist()
    return out


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("annotation", type=Path)
    parser.add_argument("--samples", type=int, default=128)
    args = parser.parse_args()
    print(
        json.dumps(
            calibrate(json.loads(args.annotation.read_text()), args.samples),
            indent=2,
            allow_nan=False,
        )
    )
