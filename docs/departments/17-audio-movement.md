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

## 2 · Rubber response

In the repeated sole audition every footfall squeaked and about 32% of its
energy persisted past 60 ms. Detect negative velocity work and the crossover
threshold. Use one of two five-variant banks, a soft roll and a loaded one
with intermittent rubber slip. A 12-step audition now has a chirp only each
fourth (configured loaded) step. Example soft and loaded tail fractions
measured 0.19% and 3.52%. The 51 native transitions retained tick agreement.
All 25 combined tests and production build passed. Chromium Space + D produced
four foot sounds with no browser errors. Next correct stereo placement at the
supporting foot rather than the pelvis.

## 3 · Position the support

All 51 events were at the player root. Alternating left/right support now
uses the direction of the first push and half the neutral 0.57 m stance from
biomechanics fb2dac3. The sign of movement is already in world space. Across
the same harness, 40 of 51 events moved in the expected stereo direction.
Eleven were already at the pan limit. Mean absolute change was 0.1575 on
the −1 to +1 scale. This is a support estimate, not a tracked sole position.
The combined build, 26 tests and four-shoe keyboard exchange passed.
Next test split steps following opponent contacts.

## 4 · Split-step silence

A native rerun with split cues each second exposed 53 estimates against
48 support transitions. Only 42 fell within ±12 ticks. The engine starts
a receiver split on the tick following a paddle event. Suppress alternating
footfalls during a 36-tick split for slow receivers, unless a known swing
intervenes. The same trace now gives 48 of 48 on the expected ticks. The
51 unsplit transfers were unchanged. The combined build and 27 tests passed.
One Chromium key release was delivered 85 ms late, outside the controls
fixture's 75 ms buffer, and did not trigger a serve.
An isolated 384 × 216 rerun delivered release in 33 ms and confirmed four
shoe sources and a complete scored serve. Next cover the two-foot landing
omitted by the alternating support estimator.

## 5 · Two-foot landing

The native split trace also contained 11 returns from flight to double
support. These were inaudible. Add one quieter centred plant on the first
estimated grounded tick, avoiding alternating shoe sounds in the air.
With 48 support changes and 11 landings, 59 of 59 matched their simulation
tick. The combined build and 28 tests passed. Chromium Space + D emitted
five shoe sources around a scored point. The public ABI cannot confirm a
cancelled takeoff at a court boundary, so this is a prediction. Next check
the estimator against changes to the composite engine and keep a repeatable
regression fixture for the support trace.

## 6 · Frame boundaries

Department 22 reported approximate visual stroke midpoints at 0.52, 1.20,
1.62 and 2.10 s in a 25 fps window. They are uncertain visual phases. We
used only the intervals to stress a synthetic exchange, never as recorded
audio measurements. Over 240 possible offsets, the first event set an
arbitrary phase. Worst subsequent spacing error was 20.0, 20.83, 16.67
and 8.33 ms at 25, 30, 60 and 120 fps. Seed scheduling from the observed
frame interval after warmup. Error is below 2 ms across that sweep with
a measured scheduling lead below 48 ms. This deliberately allows up to a
frame of buffering when rendering slowly. At 120 fps the worst error was
1.17 ms. Build, 24 standalone tests, 32 composite tests and Chromium
Space + D passed with two paddle sources, four shoes and three bounces.

The later composite used host 48e0af8, engine 9d2f01a, ball 3fbc483,
paddle ee23263, biomechanics fb2dac3, controls da9f0bd, AI 82d7f39 and
match c8f9f24. Next check support agreement on this revision.

## 7 · Native cross-check

Counts alone did not expose which step drifted. Added an optional C++17
oracle covering five motion paths both with and without split cues. It
compares every support change and plant by scenario and tick. The newer
fb2dac3 revision changed the native trajectories to 54 ordinary contacts
and 63 in the split set, including 11 plants. All 117 matched their original
tick. This verifies these paths only. Run `AUDIO_NATIVE=1 npm test` with
native/biomech present and a host C++17 compiler. The browser-only tree
passes 24 tests with this check skipped, the combined tree passes 33 with
it enabled. Both builds passed. Chromium Space + D produced four shoes,
two blades and three board contacts. Next verify with merged departments
and address any changes in their timing or module lifecycle.
