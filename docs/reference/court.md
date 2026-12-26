# Court appearance audit

Run `python -B tools/reference/court.py "$VIDEO" "$PRIVATE/table.json" > "$PRIVATE/court.csv"`
using the calibration annotation from the reference guide. Frame indices and elapsed
presentation times line up with the decoder output. Each edge score is the fraction
of 48 probes where at least one RGB channel changes by 20 or more code values between
points 3 pixels inside and outside the annotated perimeter. The geometry candidate
requires support of at least 60% on three of the four sides. Occlusion can hide a
single edge. A candidate can match across an edit when the tabletop remains visible.
Review the cut reports and original images before grouping frames into rallies.

Each frame also reports median encoded RGB across four patches. Each patch samples
a 9 × 7 grid evenly in tabletop space and omits the centre, edge and net zones.
The homography only maps the playing surface. Use a clear matching frame to obtain
`surface_rgb`, then optionally add that three-number array to the annotation for a
second scan. The appearance check needs at least three patches within 0.08 in every
RGB channel after normalizing by their sum. This is a heuristic for display colors
under similar grading. It cannot determine radiance or fixture power.
