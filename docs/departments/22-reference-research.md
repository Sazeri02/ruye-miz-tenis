# Department 22 · Reference research

## 01 · Frame integrity

The first risk was treating a nominal frame rate as a clock. Added a sequential decoder
with an interval histogram, cut candidates and per-frame CSV. Tested via both command
line modes using a generated, variable-cadence clip. Two tests pass. All 30 frames
appear in order, with 28 intervals of 40 ms and one of 60 ms, last PTS 1.18 s.
The only flagged cut was the scripted change at frame 25. No input name in JSON.

These figures are synthetic test evidence. Source decoding is pending private access.
No footage-derived calibration is claimed. Next, measure table perspective with
independent control points and bound sensitivity to corner annotation errors.

## 02 · Camera fit and independent reprojection

Baseline 103eb86 supplies right-handed SI coordinates and the net height. The
offline fit now emits a Three.js world matrix, vertical field of view, tape
landmarks and perturbation sensitivity. All four Python tests pass. The synthetic
Three.js round trip passed 0.001 px tolerance, and deliberately moving one tape
landmark by 8 px failed at 3 px as expected. A 128-trial ±1 px sensitivity run
gave a vertical field range of 22.85°–24.41° around the fixture's 23.64° value.
These numbers demonstrate sensitivity only. Initial frontend build passed, while
the baseline Vitest command found zero tests. Next, distinguish moving ball
candidates from static lines and explicitly represent gaps.

## 03 · Ball observations

Whole-frame change did not localize the ball. Added a temporal contrast and size
filter for selected shots. Five CLI and geometry tests pass. On the artificial
30-frame sequence, 25 of 26 eligible visible locations were recovered at zero
centroid error. The first frame and cut were excluded. Both hidden frames were
blank. At frame 12 a white marking split the ball into two competing components.
Next, test a narrowly constrained repair and challenge it with a second moving dot.
