# 17 · Foot contacts

## 1 · Simulation cadence

The original 0.49 m travel trigger matched one of 51 support changes within
±12 ticks (50 ms) at 240 Hz. An isolated native harness used the locomotion
implementation at b5911dd and a neutral near-side start (0, 0, 2.15). Five
four-second sequences used slow lateral reversal, lateral stops, full
crossover, longitudinal reversal and combined diagonal reversal. Counted
left-to-right and right-to-left transitions. This excludes stationary and
flight states. These data measure agreement with the model only.

The audio observer samples the published root positions before each native
step and once at frame end, rejecting duplicate ticks. Its cadence estimate
matched all 51 transitions on their original ticks. Without the input hook,
frame-only updates at 60 fps matched 51 (mean absolute error 7.84 ms). At
25 fps frame-only playback missed 13 and made 24 extra contacts. Use the
full loop for reliable timing. The shared ABI has no direct foot support or
flight flag, so an inferred step may be wrong during a split or obstruction.

The 24 composite tests and build passed. One WebGL run did not initiate
a serve. A second isolated Space + D run emitted four shoe cues, one blade,
two board, one floor and one crowd response without browser errors.
Next give low-effort shuffles a separate sound from high-load braking.
