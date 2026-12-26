# Offline reference analysis

Keep source video, images, paths, identifiers, detailed working files and logs outside the checkout.
Review numeric output before including any summary here. These Python tools are offline
research utilities and have no runtime dependency in the browser.

## Decode every video frame

Run from the repository root with Python 3.12. Use a local input and a private working directory.

```sh
python3 -m venv ../analysis-env
. ../analysis-env/bin/activate
python -m pip install -r tools/reference/requirements.txt
python -B -m unittest discover -s tools/reference -v
python tools/reference/analyze.py "$VIDEO" > "$PRIVATE/summary.json"
python tools/reference/analyze.py "$VIDEO" --frames > "$PRIVATE/frames.csv"
```

The summary reports coded dimensions, sample aspect, stream time base, average rate,
declared and decoded frame counts, first and last video presentation times, distinct
frame intervals and candidate cuts. Container duration can include audio beyond the
video. The video span excludes the final frame duration. Decoded duration includes it
only when known. Missing or non-monotonic timestamps and mismatched declared counts
fail the scan. Discard partial CSV if the process fails.

CSV frame numbers start at zero. Multiply integer PTS by the stream time base for
presentation seconds. Elapsed time is relative to the first video frame. Adjacent
frame intervals, including variable cadence, are measured directly. Never substitute
frame number divided by nominal frame rate.

The 160 × 90 grayscale proxy yields display-code percentiles and change from the
previous frame. Candidates require mean absolute change ≥18 and ≥35% of pixels
changing by ≥24 levels. Repeated thumbnails indicate identical downsampled arrays.
Flashes, wipes, pans and static scenes can confuse these heuristics. Review shot
boundaries and playing intervals manually. Grayscale values depend on transfer
function, conversion, exposure and grading. They cannot establish physical illuminance.

## Recover a Three.js broadcast camera

Annotate a stable square-pixel shot in native resolution. Use raster coordinates in
pixels, origin at upper left, right and down positive. Identify the tabletop's **outer**
corners in world order near left, near right, far right, far left, then the tape top
directly over the left and right sidelines. Use visible points only. Save the four
pairs in `corners`, the two tape pairs in `net`, image width and height in `size`
and an estimated coordinate error in `pixel_bound`. To practice on synthetic data
with the virtual environment active and project dependencies installed, run

```sh
PYTHONPATH=tools/reference python -B -c 'import test_reference as t,json; print(json.dumps(t.camera_fixture()))' > "$PRIVATE/table.json"
python tools/reference/calibrate.py "$PRIVATE/table.json" > "$PRIVATE/pose.json"
node tools/reference/check-camera.mjs "$PRIVATE/table.json" "$PRIVATE/pose.json" 3
```

The fit assumes a centred principal point, square pixels, zero lens distortion,
and the contract's 1.525 × 2.74 m surface at Y = 0.76 m. It estimates focal length
and extrinsics from corners only. Tape heights of 0.9125 m are an independent
check. The last command loads the column-major world transform into a parentless
Three.js PerspectiveCamera with the reported vertical field of view and original
aspect. It fails if any of the six projected points misses by more than 3 px
(configurable). Reject visibly distorted or shifting views. A low corner residual
alone is weak evidence with seven fitted parameters and eight observations.

The sensitivity interval is the 5th–95th percentile of refits with independent
uniform perturbations of each corner coordinate at the chosen bound. It excludes
systematic crop, camera-model and annotation bias and is not a confidence interval.
Check all four parameter ranges before tuning camera distance or zoom. Never
intersect the airborne ball with the table plane to infer a 3D trajectory.

## Review a ball track

```sh
python -B tools/reference/track.py "$VIDEO" 0 29 --diameter 6 > "$PRIVATE/candidates.csv"
```

Replace the inclusive frame indices with a reviewed, stationary shot. Measure
the visible diameter in pixels at that depth. Iterate for long depth changes.
The detector retains bright connected components that gained ≥30 gray levels
and match the size filter. The output includes elapsed seconds, candidate count,
centroid (u,v) in pixels, bounding box width and height, and changed-pixel area.
Time zero remains the start of the video even when the range starts later.

A unique candidate can still be clothing or a graphic. Reject false positives by
reviewing the original frame and its neighbors. A missing observation has no
coordinates. Causes include low contrast, occlusion, stationary ball, overlap,
motion blur, cuts and competing highlights. Keep gaps through scoring and label
occlusion only if confirmed by review. This detector cannot recover depth, spin
or contact timing independently.

A `split` state marks two small fragments aligned across a stationary bright
horizontal or vertical stripe. The tracker reports their midpoint with count 2,
their joint bounding dimensions and summed changed area. Review these manually.
The repair requires a continuous stripe in both frames and comparable fragment
sizes. It deliberately leaves diagonal, edge-clipped and unresolved cases open.

## Bracket strokes and measure projected joints

```sh
python -B tools/reference/rally.py "$PRIVATE/frames.csv" "$PRIVATE/review.json" > "$PRIVATE/rally.json"
```

Use the schema in `tools/reference/example.json` with reviewed frame numbers. The
example's events and joint landmarks are fabricated numerical inputs to test the
math. They are neither detected features nor targets for gameplay.

* Select a single stable playing interval, inclusive. Review camera cuts first.
* For each observed contact, record last possible pre-contact and first possible
  post-contact frames, side 0 (near) or 1 (far) and serve, forehand, backhand or
  unknown. Widen brackets to cover uncertain exposure and blur. Missing strokes
  can span multiple turns. Check that the video is live speed.
* Provide visible 2D triples in pixel space, shoulder–elbow–wrist or hip–knee–ankle,
  from the same limb. Use null for uncertain landmarks. Specify a radial pixel
  bound per landmark. Angles are interior image-plane angles. Two segments of
  lengths a and b have a conservative angular error of asin(2r/a) + asin(2r/b)
  for radius r. Unresolved segments give null. Perspective can radically change
  the angle. Do not drive 3D skeleton joints directly with it.

Offsets start at the reviewed range's first PTS. Time between contacts ranges
from the later lower bound minus the earlier upper bound to the later upper bound
minus the earlier lower bound. The reported engine tick envelope rounds outwards
at 240 Hz. Distinguish observed times from simulated tick indices.

Use the CSV row's rational time base and integer PTS for tick calculations.
Decimal seconds are for display and consistency checks. The optional system
FFprobe test compares every timestamp and time base with a second tool.
Unknown sample aspect ratio appears as null and requires verification.

See [court appearance audit](court.md) for repeated camera views, patch brightness and segment checks.

The `overlap` state corrects a leading-edge bias when part of a bright object
overlaps the previous frame. Here the area and bounding box cover the complete
compact bright footprint. Components touching long lines are excluded. As with
all candidates, verify the original images before accepting a measurement.

For an opt-in check of low-contrast smear, add `--blur`. Only when the standard
detector misses does this test positive changed components for a narrow transverse
spread and an elongated principal axis. The `streak` center is weighted by positive
temporal contrast. It can be displaced by overlap and background texture. Multiple
plausible streaks remain ambiguous. Treat all such results as review prompts.

For coordinator-reported facts and derived studio checks see [calibration observations](calibration.md). The full test suite also needs Node and the project dependencies from `npm ci`.

On a short unobstructed flight, `--continuity` uses the last two consecutive
measurements and actual presentation intervals to identify a sole blob within
one expected diameter of a constant-velocity prediction. A `gated` location
is still an observed blob. Neither ambiguous candidates nor missing samples
are filled with forecast positions. Restart the reviewed range at a cut,
bounce, or stroke. The predictor does not model deflections.

With continuity active, a lone outlier after two measurements is a
`discontinuity`. An interval over 125 ms following a measurement triggers
`gap`. Both leave coordinates blank and reset history. Review detections after
a reset, especially in clutter. A new first detection remains unverified.

For a broadside view, substitute `--broadside-px 201.6` for `--diameter` if
the 2.74 m long edge measures 201.6 px and is roughly parallel to the image
plane. This implies about 2.94 px per 40 mm ball at that depth. Perspective
changes with depth and a diagonal view invalidates the scale. A `thin` value
of 1 flags a footprint occupying only a single row or column. Such a dot
provides especially weak evidence. No contour can establish its spin.

[Compare integrated native matches and camera measurements](comparison.md) when the gameplay dependencies are available.
