# Analog short service checks

Use an integrated checkout after `npm run release`. Redirection keeps
per-event traces outside the repository. The results describe a
simulated controller, with no physical hardware latency measurement.

```sh
node tools/reference/analog.mjs > "$PRIVATE/analog.jsonl"
```

The standard gamepad reader samples neutral, serve down, serve up and
neutral. It uses button 5, right stick angle from down (positive toward
the right) and one of triggers 6 or 7. A virtual pad supplies raw
values to the actual controls module. The released command then runs
through the production WASM bridge. Hold affects charge. The first grid
uses command tick 29 throughout, as in the digital service study.

Use five angles from −45° to +45°, three stick radii from 0.8 to 1,
trigger differences −1, −0.55, 0, +0.55, +1 and holds 20, 80, 140 and
260 ms. This gives 300 distinct commands, each exercised with seeds
16, 18, 20 and 22. These are new seeds relative to the digital grid.
The grid deliberately emphasizes short commands. Counts do not estimate
a player population or sample real service frequencies.

At a079f7d the receiver landed 61 of 1,200 returns after any net touch.
With native/engine 616ac6f and native/ai plus src/ai 5e761b6 added, it
landed 1,185. All 15 unsuccessful cases in that combination had a full
stick deflection and 20 ms hold. Twelve occurred for seed 16, three for
18. The grid cannot isolate which component caused the improvement.

## Charge and submission time

Use `--timed` to submit the mapped command on the first simulation tick
after 120 ms plus the hold. The four ticks are 34, 49, 63 and 92 on
this idealized clock. The combined candidate retained every outcome,
actor, event kind and event tick relative to submission across all
1,200 retimed cases. Some floating values changed. The largest absolute
single-coordinate difference at an event was 1.07 micrometres rounded up.

```sh
node --test tools/reference/check-analog.mjs
node tools/reference/exchange.mjs pad > "$PRIVATE/pad.json"
node tools/reference/service.mjs --verify "$PRIVATE/pad.json"
```

The Chromium driver supplies a virtual standard controller using the
browser gamepad API. It points the stick diagonally toward a short
right-hand target, sets left trigger pressure to 0.55 and holds the
serve bumper for 20 ms. This is a separate seed-zero check. On the
combined build it submitted at tick 34 with aim (+0.88,+0.88), power
0.189696 and spin −0.526316 after the trigger dead zone. All eight
events matched the release WASM point with zero position difference.

## Signed rotation through both service bounces

Run `node tools/reference/signs.mjs "$PRIVATE/analog.jsonl"`. The top
component is defined in [the service study](service.md). The comparison
pairs each serve exit with the tick containing its first table bounce.
Ambiguous brackets count as missing. A reversal requires a strictly
negative exit and a strictly positive first rebound on the same trial.

| Raw trigger difference | Serve exit | First bounce | Second bounce | Before receiver | Receiver exit |
|---|---|---|---|---|---|
| −1 | −26.13 | +112.34 | +116.42 | +113.96 | −61.39 |
| −0.55 | +20.01 | +147.79 | +133.30 | +130.60 | −58.57 |
| 0 | +70.47 | +165.69 | +143.30 | +140.51 | −75.61 |
| +0.55 | +85.85 | +165.44 | +144.22 | +141.05 | −81.01 |
| +1 | +99.69 | +165.14 | +144.22 | +141.51 | −84.32 |

These are candidate medians in rad/s, with 240 samples per row. Every
full cut reversed by the first rebound. No −0.55 input produced a
negative exit. All 1,200 receptions had positive incoming and negative
outgoing top. This directional consistency is specific to the simulated
short returns, not a rate established from live footage. On a079f7d
the same browser controller route returned onto the receiver's half.
All eight observed events matched the production WASM run there too.

## Bracket the pressure where service spin changes sign

```sh
node tools/reference/analog.mjs --pressure > "$PRIVATE/pressure.jsonl"
node tools/reference/signs.mjs "$PRIVATE/pressure.jsonl" --pressure
```

This diagnostic steps the raw left trigger from 0 to 1 by 0.02,
with seed 16 and submission at tick 29. At each fixed angle, radius
and hold the program scans every entry, grouping by whether signed
top is strictly negative. Missing measurements, multiple crossings
and inputs already negative at zero use separate counts.

In the combined candidate, all 60 series had a single observed
transition across 3,060 trials. The first sampled negative was
0.72 in five series, 0.74 in twenty and 0.76 in thirty-five.
The preceding sample in each series was nonnegative. These bounds
describe raw pressure on the simulated device before applying the
trigger dead zone. They do not establish a universal controller
threshold or identify unsampled transitions between adjacent values.

## New seeds and matched stick positions

Use `--validate` for a separate test on seeds 24 through 54 in steps
of two. A fixed 64-point Halton sequence varies angle within ±45°,
hold from 10 to 100 ms, trigger difference between −1 and +1 and
stick radius between 0.8 and 1. Pair each input with a full-deflection
variant at the same angle, hold, pressure and seed. Changing radius
also changes both aim components and the charge adjustment.

| On 616ac6f plus 5e761b6 | Landed | Own half | Missed to floor |
|---|---|---|---|
| Interior | 984 | 2 | 38 |
| Full deflection | 970 | 53 | 1 |

Of 1,024 pairs, both returned in 932. Only the interior input worked
in 52 and only full deflection worked in 38. Neither worked in two.
On a079f7d only one interior return landed. The candidate's full-stick
misses spanned holds of 11–50 ms. The earlier all-at-20-ms finding
described only the first grid. The test reuses 16 deterministic seeds
and clusters near short serves. Avoid treating each row as a separate
player, inferring probabilities of success or fitting a new preset
from the validation sample.

## Check the first surface before diagnosing a miss

In the candidate validation set, all 38 interior returns to the floor
had no intervening contact. The one full-stick floor miss touched the
net first. Of 55 own-side bounces, 29 followed a net contact. Every
successful return hit the opposite half before touching the net.

The validation sampler saves a `crossing` when the ball centre descends
past 0.78 m in a free-flight tick following the receiving hit. It includes
the two X/Z samples surrounding that height, plus a straight interpolation.
It stops at any subsequent contact. All 38 interior floor misses were
inside the sidelines on both samples. For 32, both Z samples were
beyond the end line. The other six straddled the line. The interpolated
excess ranged from 3.55 to 161.06 mm with median 51.31 mm. Check
subtick motion on the six ambiguous cases before labeling every shot.

## Resolve the end-line crossing in the native solver

```sh
node tools/reference/analog.mjs --validate > "$PRIVATE/paired.jsonl"
node tools/reference/signs.mjs "$PRIVATE/paired.jsonl" --floor > "$PRIVATE/floor.txt"
g++ -std=c++17 -O2 -I native tools/reference/landing.cpp -o "$PRIVATE/landing"
"$PRIVATE/landing" --plane < "$PRIVATE/floor.txt"
```

Only cases with a floor immediately following the receiving contact
qualify. The native replay checks the first event and tick and requires
the horizontal coordinates of both samples to agree with WASM within
1e−8 m. It evaluates the native flight integrator at fractional times,
bisecting the vertical crossing 32 times. Output columns give the
zero-based validation row, event, elapsed ticks, X and Z in metres,
and milliseconds into the crossing tick. Discard partial output on error.

All 38 candidate misses cleared both sidelines by at least 249 mm.
All were long at this height, including the six ambiguous from the tick
endpoints alone. End-line excess ranged from 3.55 to 161.09 mm with
median 51.35 mm. The largest absolute Z difference from straight
interpolation was 0.065 mm rounded up. These values describe model
accuracy within this sample. They do not estimate a real ball's error
or the clearance of an edge strike. Keep the engine's contact verdict
authoritative.
