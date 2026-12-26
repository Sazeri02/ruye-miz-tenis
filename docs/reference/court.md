# Court appearance audit

Run `python -B tools/reference/court.py "$VIDEO" "$PRIVATE/table.json" > "$PRIVATE/court.csv"`
using the calibration annotation from the reference guide. Frame indices and elapsed
presentation times line up with the decoder output. Each edge score is the fraction
of 48 probes where at least one RGB channel changes by 20 or more code values between
points 3 pixels inside and outside the annotated perimeter. The geometry candidate
requires support of at least 60% on three of the four sides. Occlusion can hide a
single edge. A candidate can match across an edit when the tabletop remains visible.
Review the cut reports and original images before grouping frames into rallies.
