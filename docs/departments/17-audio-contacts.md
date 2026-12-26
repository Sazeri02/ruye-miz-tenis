# 17 · Contact dynamics

All measurements below refer to synthesized signals or published engine
snapshots. Listening used the original game mixer at the Chromium entry
point, with no microphone or media inputs. A local composite adds the
engine at e7eff58 and AI at 84634f1 to the cf14115 integration with
the movement changes from PR #27.

## 1 · Compression continuity

Across 8.999 and 9.001 m/s the prior velocity switch introduced 34.49%
relative RMS difference on a blade, 33.35% on the table and 18.68% on the
floor. The faster hit was up to 0.73 dB quieter. Interpolate matched modal
seeds under a smooth speed envelope. Chromium continuity() measured 0.065%,
0.058% and 0.032% respectively. All power changes were below 0.001 dB.
The integrated build and 25 audio tests passed. A recorded synthetic
Space + D exchange produced two paddle, three board, three shoe, one floor
and one crowd source. Peak −13.5 dBFS and mean −42.0 dBFS after Opus
and mono conversion. The board and blade were close in level. Next
distinguish a grazing bounce from a hard downward strike at equal speed.

## 2 · Board incidence

The engine supplies incoming speed magnitude. At equal 10 m/s, vertical
speeds of 0.5 and 6.4 m/s previously had identical gain. Copy the last
observed velocity, apply it only to the first physical contact of the next
tick and retain a tangential contribution for skims. New gains at the same
position were 0.2183 and 0.3934, separated by 5.11 dB. Stale snapshots,
secondary contacts and mutable inputs have regression checks. The 27 audio
tests and integrated build passed. Listening to the scored keyboard
exchange distinguished board and blade, peak −13.0 dBFS after mono Opus
conversion with no page errors. Next distinguish racket centre and rim.

## 3 · Off-centre blade response

At fixed speed all impacts had the same timbre irrespective of position
on the blade. Project the world contact onto the two rotated blade axes
using the equipment radii and blend in a short wood component over the
outer 40%. End-of-tick pose uncertainty makes this a broad colour estimate.
In the five-hit listening sweep, centre vs edge energy above 3 kHz rose
from 18.2% to 28.0%. The edge was about 3 dB quieter. Invalid or missing
poses retain the central sound. All 28 audio tests, integrated build and
a keyboard point passed. Mono audition peak −12.8 dBFS. Next measure the
effect of the change in surface rotation across an impact.

## 4 · Contact brush

A WASM trace at 0.15 serve power changed the ball spin by about 178 rad/s
on the first return yet the timbre was identical to no change. Map angular
change times the ball radius to a short filtered friction layer. The layer
is silent for constant spin and bounded for extreme changes. Use 38% of
the paddle amount at the table. A five-level listening sweep gave energy
centroids of 1939, 1965, 2008, 2086 and 2219 Hz, with only 0.43 dB RMS
change. Chromium keyboard point and 29 tests passed. Spin change is an
impulse proxy, not a measured rubber slip speed. Next budget the cold
synthesis cost for dense exchanges.

## 5 · Live cue preparation

Four cold Chromium pages each played five uncached six-cue batches and
five repeats. With live venue mode the uncached batches averaged 15.45 ms
and peaked at 29.5 ms. A two-stage worker now transfers the 56 mono layers
(688,320 bytes of PCM) before rendering the ambience. The same stress run
averaged 3.30 ms with 14.4 ms worst case. The background room-ready range
was 269–435 ms, previously 274–424 ms. The immediate fallback is retained
for gestures that precede worker delivery. All 30 audio tests passed with
a matching worker seed and bounded memory. Integrated Chromium keyboard
point, release bundle and listening passed, peak −12.7 dBFS after the same
conversion. Next check unsupported-worker behavior and peak room stability.

## 6 · Browser fallback

Missing or policy-blocked workers ran venue synthesis during unlock.
Those Chromium cases took 395 and 291 ms and did not yield a frame. Use
the same deterministic generators in cancellable message tasks when
workers fail. A three-path rerun (missing, blocked, asynchronous error)
showed 11.6/1.9/1.2 ms setup with 28/15/17 presentation frames before
completion. Largest observed batches were 35.3/6.6/33.4 ms despite a 3 ms
yield target, so this is not a hard budget. An earlier cold run had a
123 ms gap. All eight generated channels matched the synchronous version
sample by sample, cancellation passed and 31 audio checks passed. Release
build and a keyboard point completed with no browser errors. Next profile
and reduce scratch allocations on the fallback path.

## 7 · Venue scratch memory

Generating applause allocated a second stereo pair per reaction. Filtering
the initial noise directly in its output array took Float32 allocations
for the 48 kHz venue from 12 arrays / 2,856,000 bytes to 8 / 1,953,600.
All 1,929,600 bytes of the eight 44.1 kHz reference channels matched
the earlier output. All 31 audio tests and the integrated build passed.
The keyboard exchange was audible from the user entry point, with two
distinct blade transients and a softer floor hit, no browser errors and
mono Opus peak −12.6 dBFS. Next evaluate the repetition of the arena bed.
