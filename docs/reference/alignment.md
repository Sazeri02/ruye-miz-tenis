# Find exchanges for visual review

Use the [native match sampler](comparison.md) and pass `--fits` to
`compare.py` when inspecting a single build. This adds one record per
four-hit sequence compatible with all four apparent stroke windows,
without changing the playback rate or expanding the intervals.
`origin_ticks` gives the range of simulation ticks at which local
source frame zero could begin. It can be fractional at 25 Hz against
240 Hz. A single offset must work across the entire exchange.
`first_side` is the engine player index, not the screen side.

For each build we used eight seeds at each of three near-side pilot
levels. The far player retained its native opponent. The candidate
was a079f7d with engine 616ac6f and opponent 5e761b6.

| Build | Paddle events | Eligible gaps | Gap ticks p05 / median / p95 | Eligible windows | Fits |
|---|---|---|---|---|---|
| a079f7d | 5,939 | 2,387 | 89 / 112 / 123 | 290 | 0 |
| Candidate | 6,741 | 3,027 | 93 / 110 / 179 | 281 | 8 |

Five pairs of candidate paddle events occurred on the same side one or
two ticks apart. Both events of each pair were excluded from timing.
Of the eight fits, six begin on side 1. To test a left-first composition
with side 0 on the left, the earliest available match uses seed 6,
pilot level 0 and ticks 13479, 13626, 13740, 13844. Its possible
frame-zero interval is [13344.6, 13347.6]. Fitting the timing cannot
establish how the bodies looked or moved.

## Verify the pilot in the release build

```sh
python -B tools/reference/compare.py --fits "$PRIVATE"/matches/*.csv > "$PRIVATE/fits.json"
node tools/reference/pilot.mjs "$PRIVATE/fits.json"
```

The fixture runs the near pilot on the exported AI bridge using only
tick, phase, server, score and positions, with the same seed multiplier
as the native probe. The game retains full control of the other player.
It checks the serve ID, all four paddle events and both X/Z root ranges.
The latter allow six micrometres for native decimal serialization and
the report's five-place rounding. All eight candidate windows reproduced
with maximum range difference below 4.87 micrometres. This checks the
release simulation, not the camera, animation or physical scanout.

## Check the actual court

From a built game with the matching WASM in both public and dist, run

```sh
node tools/reference/review.mjs "$PRIVATE/fits.json" 3 "$PRIVATE/new-review"
```

Use the zero-based fit index in your own file. This Chromium fixture
requires an existing parent outside both checkouts and a new output
directory. It injects previously verified pilot inputs after normal
controls in a temporary Vite transform. No poses, events, camera or
pixels are supplied. Native state is advanced to one second before the
selected window. Animation and presentation history begin there.
The fixture compares app events against the standalone WASM run.

In a 640×360 low-quality replay of candidate seed 6, ten events matched
exactly. From tick 13346 through 13922 there were 52 submitted frames.
All projected near edges were 31.50% wide, matching the approximate
31–32% width estimate. At the start the tabletop spanned y=.525–.675.
Both complete players, central umpire and lower-left score were visible
in the six wide captures inspected. The last capture showed the winner
close-up. Projected skinned vertices (8,903 per athlete per draw) had
median vertical extents of 31.55% and 32.69%, above the rough 25–30%
estimate. No projected vertex fell under the score or beyond the
viewport in that window. This checks geometry including hidden vertices,
not unobscured pixels. Do not apply a global zoom correction on that
basis. Requested 40 ms steps sometimes yielded gaps up to 29 simulated
ticks between submissions. Inspect the actual tick field per capture.

The fixture now requests 20 ms steps, records the immediately preceding
submission and captures the first presentation at or after each paddle
event. Repeating seed 6 gave waits of 1, 3, 4 and 6 ticks (4–25 ms
of simulated time). The first submitted frames showed the players
alternating left, right, left, right. At the fourth capture the ball
was already clear of the paddle. Waits are specific to a controlled
browser replay with software WebGL and GPU pacing. These are neither
hardware latency estimates nor the measured instant of a visible swing.

## Inspect movement direction

```sh
node tools/reference/posture.mjs "$PRIVATE/new-review/review.json"
node --test tools/reference/check-coverage.mjs
```

Measure between the first submitted poses following contacts one and
four, inclusive. Use rig joint origins in the submitted world matrices.
Depth increases away from the net at each end. Largest retreat is the
largest depth increase from any earlier sampled pose, with a floor of
zero. Stance is the horizontal distance between ankle bones. Trunk lean
uses hip-to-chest in the vertical and court-depth plane, positive toward
the table. Knee flexion is zero when straight. The hand marker is a
wrist joint, not the paddle contact patch. Extremes between draws can
be missed. These angles describe the virtual rig only.

In a repeat of seed 6, 71 samples with at most ten ticks between them
gave right-side hip depth change of −.265 m and maximum retreat of
.026 m. Stance was .650–.672 m, trunk lean 6.8–18.2° and knee flexion
41–81° across both legs. The left athlete's lateral hip range was
.908 m versus .163 m on the right. There is a clear step in on the
right, unlike the retreat in the reviewed exchange. Keep this case for
timing and close-table checks. Avoid labeling it a retreat test.

## Check the rest of the rally

```sh
node tools/reference/ending.mjs "$PRIVATE/fits.json"
```

For every fit, map the last hit, any additional paddle events and the
first point into local 25 Hz frame intervals. Use the whole feasible
origin interval, without rounding the midpoint to a game tick. Compare
the point with the approximate relaxation landmark at frame 60 only
as context. A scoring event and the visible relaxation of both players
are different phenomena.

The six right-first candidates all scored before frame 60. In both
left-first candidates the point came later. Seed 6 included a further
paddle event and point in the same tick at frames 60.98–61.29. Seed 5
at level 1 had no further hit and scored at frames 73.38–73.69.
In Chromium, the second sequence (fit index 7 in this run) reproduced
eleven events exactly. Both players were still in a ready stance with
the ball in flight at the frame-60 capture. Across 78 draws between
the selected contacts, the right athlete showed .474 m lateral hip
range, .238 m peak retreat and −.022 m net depth change. This is a
better case for inspecting a step in and recovery than seed 6. Neither
sequence establishes an exact reconstruction of movement or timing.

## Integrated engine check

The native sources at 7e3f7e7 yielded 9,087 events, 5,611 gaps (105,
118, 155 ticks at p05, median and p95) and 39 fits in 2,771 windows.
Thirteen began with side 0. Four of 15 same-side pairs were within
one tick in the sense of an identical tick index. One example in seed 4
at level 0 is tick 13537 with reported speeds 6.178 and 11.209 m/s.
The parser retains both when the speeds differ and the second row has
zero new excursion at exactly the first row's root positions. Other
equal-tick records are rejected. As for staggered same-side pairs,
neither event contributes to a timing gap or four-hit window. Do not
interpret these as two distinct player stroke gestures.
