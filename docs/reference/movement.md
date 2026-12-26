# How much court do the simulated players use?

The [reviewed live interval](calibration.md) includes a wide lateral
retreat and a compact counter. We do not have a measured world distance
for either movement. Test whether the game produces both behaviours and
avoid prescribing a numerical movement threshold from the source.

## Equal weighting per match

Run [the comparison](comparison.md) on one file per complete match.
For each eligible four-hit window, take the larger of the two players'
root ranges along each axis. The two maxima can refer to different players.
The program summarizes both the median and maximum of those values in
each match. It then reports percentiles over eligible matches with each
match weighted once. Compare typical motion and extreme motion separately.
A maximum can increase simply because a match has more eligible windows.

| Staged set | Matches | Windows | Median typical X | Median maximum X | Median typical Z | Median maximum Z |
|---|---|---|---|---|---|---|
| Original native sample | 24 | 274 | 0.608 m | 1.009 m | 0.034 m | 0.053 m |
| Updated native sample | 24 | 391 | 0.183 m | 0.564 m | 0.028 m | 0.047 m |

These are ranges over the full time between the four contacts. They
exclude the service flight and ambiguous same-side contacts. X measures
lateral extent, Z measures in-and-out extent. The sign and order of the
steps cannot be reconstructed from a range alone.

## Separate the four changing components

Rebuild the [native sampler](comparison.md) for each combination below.
Use the same 24 seed and skill pairs. Compare sets by seed and skill
using `python -B tools/reference/compare.py --baseline "$BEFORE"/*.csv -- "$AFTER"/*.csv`.
The paired difference is the later match median minus the earlier one.
A pair without an eligible window on either side is excluded and counted
separately from the eligible pairs. The two sets must have matching keys.

| Directory | Earlier | Later |
|---|---|---|
| native/ai | 89c5e1c | 993d3d4 |
| native/engine | 879b147 | 82f5164 |
| native/ball | f211bfe | 1d85306 |
| native/biomech | eafbaf2 | 1d85306 |

Contracts, paddle and rules were held at 1d85306. The 16 combinations
produced 384 completed matches. All 48 endpoint files reproduced the two
previous sets byte for byte. Swapping the ball or movement code alone
did not change any sampled CSV in these runs. That is a result for the
selected traces, not a general claim of equivalent implementations.

The four distinct sets give the following changes in median X range
within a match. Each row compares 24 seed and skill pairs. Changes in
one configuration can change which rallies lasted long enough to count.

| Change | Other component fixed | Matches with a decrease | Median paired change |
|---|---|---|---|
| Opponent | Earlier engine | 24 | −0.386 m |
| Opponent | Later engine | 23 | −0.396 m |
| Engine | Earlier opponent | 13 | −0.021 m |
| Engine | Later opponent | 15 | −0.027 m |

The largest shift here follows opponent selection. Both players use this
code in the sampler. Check response to wide placements before tuning global
locomotion speed or moving the camera closer to compensate.

## Does rally length explain the difference?

Use `--opening` before `--baseline` or the input files to count only the
first four physical contacts after the serve. Shorter rallies still supply
eligible opening gaps. An ambiguous opening cannot be replaced by a later
window. All contact and pair totals continue to cover the whole match.

With engine 82f5164 and the later ball and movement code fixed, we compared
adjacent opponent revisions 84634f1 and 03ae929. The latter reserves some
lateral reach for the arm, up to 0.20 m across the body and 0.36 m on the
grip side. Each study used 24 matches.

| Opponent | Eligible windows | Eligible openings | Typical X, all | Typical X, opening |
|---|---|---|---|---|
| 84634f1 | 119 | 97 | 0.564 m | 0.613 m |
| 03ae929 | 237 | 183 | 0.151 m | 0.136 m |
| 993d3d4 | 391 | 292 | 0.183 m | 0.190 m |
| 78c0f8c | 723 | 607 | 0.149 m | 0.145 m |

From 84634f1 to 03ae929 all 24 matched cases showed a reduction in
typical X on openings. The median paired reduction was 0.405 m. Reserving
reach coincided with more exchanges surviving through the fourth return.
The effect persists with one window per service, although the actual ball
placements and qualifying points differ. A compact stance suits the
close-table reference. Inspect a forced wide defence separately.

## Controlled diagonal retreat

Run the [exchange observer](exchange.md) with the argument `wide`.
The driver serves at 120 ms, holds S from 620 to 1520 ms and D from
840 to 1260 ms. No second swing is requested. The exercise isolates
diagonal movement before the point ends. Use the recovery CLI on the
resulting trace and inspect `after_service`.

On the second staging in exchange.md, the 90 pose updates from first
paddle contact through the last pre-point update spanned 1.158 m in X
and 1.947 m in Z for the keyboard player. Hip height reached 0.755 m.
The opponent covered 0.013 m laterally. The projected near edge of
the table narrowed from 31.50% to 27.03% of the viewport.

The observer uses each animated foot's swing flag. Both ends of a
measured plant interval must be outside swing. Left and right ankle
displacements stayed below 0.01 mm on 45 and 53 such intervals
respectively. There were six detected swing starts for each foot.
Both flags were active in 11 samples. A flag can start before the ankle
leaves its rest height. Check geometric clearance separately. A fixed
ankle joint alone does not establish a fixed shoe sole or weight transfer.

## Ankle clearance and stance

Measure ankle height relative to each foot's median height while marked
planted. The 5 mm threshold separates clearly raised samples from tiny
departures near the beginning or end of a swing. If either foot has no
planted samples, the result is unknown. Signed stance is right minus left
ankle X with the sign reversed for the far player. Negative values indicate
reversal of the feet's lateral order relative to the table.

Of the 90 updates, six showed both ankles more than 5 mm above their
respective rest heights. The near player's stance ranged from 0.406 to
0.826 m with no reversal of lateral order. The staged animation shows a
shuffle. This diagonal input did not reproduce the reviewed crossover.
Test separate crossover animation on large side changes, keeping short
close-table steps distinct. Ankle position cannot establish sole clearance.
