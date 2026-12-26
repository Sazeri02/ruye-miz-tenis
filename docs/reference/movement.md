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
