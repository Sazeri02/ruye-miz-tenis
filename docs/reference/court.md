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

The `nl,nr,fr,fl` columns hold near-left, near-right, far-right and far-left
display-code levels, computed as 0.2126R + 0.7152G + 0.0722B on per-patch medians.
`spread` is the range and `mid` the median of usable levels. A rejected patch has
no level and contributes to neither the median color nor spread. Rejected frames
retain geometric scores but no color measurements. Without an anchor, all four
patches are unverified and `supported` stays blank. Use an anchored scan for
comparison. Check how compression shifts values before setting tolerances.

Run `python -B tools/reference/segments.py "$PRIVATE/frames.csv" "$PRIVATE/court.csv"`
with an anchored court scan and the frame scan for the same source. The output
gives inclusive geometric candidate spans, level percentiles and a spread p90.
Each rejected match or detected edit ends the previous interval. The threshold
`--minimum` defaults to a 0.5 s span from first to last PTS. Set it to zero to
include single-frame candidates. Matching timestamps cannot prove two inputs
are the same video. Keep separate private working directories for different
sources. Playing and nonplaying periods can share the same shot.

A gap greater than `--max-gap` (default 0.125 s) splits a candidate even if the
camera matches. Set the threshold from the original cadence and inspect
`max_gap_s` before using a span. Summary percentiles weight each sampled frame
equally and describe those observations only. They are not exposure averages.

## Department handoff

* Broadcast and rendering can compare camera matrices only within reviewed
  matching views. Refit when perspective shifts. Check both net landmarks.
* Lighting, arena and materials can compare the four display-code levels and
  median RGB with output from a matching calibration shot. Keep the same
  exposure and transfer settings across that comparison. Report the observed
  spread, sample count and differences alongside any suggested changes.
* Animation, biomechanics and gameplay should use the separate review command
  for contact brackets and projected joint ranges. Court matches have no stroke
  or spin labels. A view change invalidates single-camera trajectory fitting.
* QA can reproduce all generated fixtures via
  `python -B -m unittest discover -s tools/reference -v`. Keep the tests offline.
