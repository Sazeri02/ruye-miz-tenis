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
