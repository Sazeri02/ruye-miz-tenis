# Receiving-stroke sensitivity

These tests describe simulated shots only. The native code runs outside
the game and requires an integrated checkout. The first measurements use
the same base 0b0176b, engine a7753ba and opponent 32eb579 as [the service
study](service.md). Use the integrated checkout's root in Bash.

```sh
g++ -std=c++17 -O2 -I native tools/reference/response.cpp native/{engine,ball,paddle,biomech,ai,match}/src/*.cpp -o "$PRIVATE/response"
node tools/reference/service.mjs --contact > "$PRIVATE/input.txt"
"$PRIVATE/response" < "$PRIVATE/input.txt" > "$PRIVATE/baseline.csv"
```

The control pauses before the receiving swing. One path uses the entire
native tick. The other runs the clock, decision, movement, grip translation
and rally adapters on that tick, then resumes normal ticks. This permits
a change to the command before it reaches the feet and hand. Only isolated
commitments after the scripted service are supported. Discard partial
output if any row fails.

Both paths must reproduce the first receiving contact tick, point, exit
position, velocity and spin from WASM. They must also agree on the first
subsequent event, actor, tick and position. Tolerance for each vector is
1e−8 in the corresponding SI units. All 360 controls passed. The first
events agreed with the WASM traces, including 187 opposite-side table
contacts, 23 own-side table contacts, 104 nets, 45 floor crossings and
one earlier blade touch.

In five trials commitment preceded the second service bounce. In 184
of 360 trials the decision came no later than 39 ticks after that
bounce. The advanced opponent reads positions with 39 ticks of delay
and sees the snapshot from before the current tick. In those 184 cases
the observer lacked even one completed post-bounce position at decision
time. A diagnostic using a future observed bounce or contact point as
an input would give the opponent information it cannot have in play.

## Change one control at a time

Use `"$PRIVATE/response" --axes < "$PRIVATE/input.txt"`. Power spans
0 through 1 and spin command spans −1 through +1, both in steps of 0.1.
The other controls retain their original values. Each row reports the
first subsequent event, X and Z at that event in metres, plus ball
elevation, speed and travel-relative topspin on the completed receiving
tick. Positive top means a downward Magnus component. Commands are
dimensionless and may give a different sign from actual spin.

A buffered landing requires the first event to be an opposite-side
table contact with |X| ≤ 0.7125 m and Z between 0.05 and 1.32 m. This
excludes some legal returns. Among 360 controls, 183 met this test.
In 228 trials at least one sampled power succeeded. For spin the count
was 273. Taking the union of both sweeps and the controls gives 302.
Those are retrospective possibilities, not a playable policy.

Neither sweep yielded a buffered landing in any of the 25 low cases
selected by the original contact centre. All 32 variants of trial 112
bounced back on the receiver's half. All 32 variants of 312 went to the
floor. For trial 312, varying spin alone produced −172.3 to −27.4 rad/s
of top despite covering the entire command range. The incoming ball
and the prescribed face motion matter even at opposite spin inputs.

## Interaction of the two controls

Run with `--grid` in place of `--axes` for the Cartesian product of the
same settings. In 323 of 360 trials at least one of 231 combinations
produced a buffered landing. This still holds when considering the
original control and both single-axis sweeps as additional options.

| Group selected by original centre Y ≤ 0.9325 m | Trials | Own side first | Net first | Floor first | Opposite side first |
|---|---|---|---|---|---|
| Short | 21 | 3,829 | 1,022 | 0 | 0 |
| Deep | 4 | 0 | 0 | 879 | 45 |

All four deep cases reached the buffered area with power zero and spin
command −1, −0.9 or −0.8. In trial 312 at (0, −1) the ball left at
5.81 m/s and +27.43° with −171.57 rad/s top. The original was 9.45 m/s,
+14.68° and −51.85 rad/s. Slowing the blade changed several launch
variables together, allowing a higher angle to land despite the original
overshoot. No combination in the 0.1 grid solved a low short case. This
does not rule out a narrow interval between samples or different aim.

## Timing sensitivity

Use `--earlier` to advance the original swing by one through twelve
ticks, up to 50 ms. Only the stroke command moves. The virtual opponent
continues its own observations, movement commands and recovery on its
normal clock. The adapter removes the old physical swing to avoid a
second trigger. This borrows the original choice from a later state,
so these results describe mechanical sensitivity only.

Of 4,320 earlier commitments, 2,399 hit the opposite half first. In 238
of the 360 trials at least one earlier variant landed with the buffer.
Among low short trials there were 136 own-side bounces and 116 net
contacts first. All 48 low deep shots reached the floor first. Advancing
trial 112 by 50 ms moved the bounce from Z −0.431 m to −0.077 m.
Advancing 312 by the same amount moved the floor crossing farther away
from the table, from Z +3.474 m to +3.897 m. The stroke-to-contact
interval remained 17 ticks in 112 but grew from 17 to 19 ticks in 312.

## Combine timing and commands

Filter the same exported input by original centre Y from the native
contact observer in [the service study](service.md). Both files must
come from the same build. The two extra times are 6 and 12 ticks early.

```sh
awk -F, 'NR > 1 && $4 <= 0.9325 {print $1}' "$PRIVATE/contact.csv" > "$PRIVATE/ids.txt"
awk 'NR==FNR {ids[$1]=1; next} $1 in ids' "$PRIVATE/ids.txt" "$PRIVATE/input.txt" > "$PRIVATE/low.txt"
"$PRIVATE/response" --early-grid < "$PRIVATE/low.txt" > "$PRIVATE/early.csv"
```

Among these 11,550 variants, the 25 ms advance gave a buffered landing
in one short and three deep cases. The 50 ms advance gave four short
and zero deep. All four short successes were attainable at power 1,
spin input −1 and 50 ms advance, including the single case recovered at
25 ms. The other 17 of 21 short cases still lacked a buffered landing.
For 112 all 462 variants hit net or own half first. Earlier commitment
is insufficient on its own and can make some deep cases worse.

## Replay the blade orientation independently

Run `"$PRIVATE/response" --pitch < "$PRIVATE/low.txt"`. Keep the recorded
paddle centres, original commands and timing. Apply the same additional
world rotation about −X to each receiving pose from immediately before
the swing through three ticks after the original hit. A positive tilt
rotates the far blade's +Z normal upward. Recompute the collision using
the native swept solver and then fly the ball to the first surface
without another player. The zero offset must match the control hit and
subsequent surface including position. Use only trials with a single
isolated hit and a surface before any further paddle contact.

All 25 zero-offset checks passed. The 61 samples per trial span −15°
through +15° in steps of 0.5°. For the 21 low short cases the smallest
tested change by magnitude giving a buffered landing ranged from +4°
to +12°, median +7°. Constant +7° recovered only 13. The four deep
cases needed −5.5° to −6°, median −5.5°. These are the closest sampled
offsets, with no inference about untested angles.

| Trial | Tilt | Launch elevation | Speed | Top | Landing X, Z |
|---|---|---|---|---|---|
| 112 | +10° | +15.29° | 6.36 m/s | −25.63 rad/s | +0.316, +0.522 m |
| 312 | −6° | +8.93° | 9.12 m/s | −30.96 rad/s | +0.462, +1.303 m |

These are simulated contact sensitivities only. A constant offset avoids
an artificial change in angular speed inside the sample, but bypasses
the grip preparation and any change to muscle effort. Validate proposed
stroke changes through the full engine with real commands. The low
group is defined retrospectively and cannot be used as a live trigger.

## Check the user entry path

After capturing the keyboard traces using [the browser routes](service.md),
run the test from the same release checkout.

```sh
node tools/reference/check-response.mjs "$PRIVATE/response" "$PRIVATE/short.json" "$PRIVATE/deep.json"
```

The optional last input field on each native row overrides the default
release tick 29. The check uses the actual sampled commands, verifies the
first point through production WASM and compares the unmodified native
shot and zero-tilt replay. It checks grid sizes and rejects a shifted
hit tick, changed point, zero or shifted release tick, and extra field.

The fresh Chromium runs released at ticks 29 and 116, hit at 360 and 382
and reached own side or floor at 407 and 575 respectively. Both groups
of seven events matched exactly. The nearest buffered samples remained
+10° and −6° at those release times. These offsets were applied only
in the diagnostic solver, never in the displayed game.

## Same-tick receiving decisions

The commitment tick can contain one receiving-side service bounce.
Keep that impulse in both control paths. Other events on that tick
remain unsupported. With main a079f7d plus engine d3eb84f, trial 198
starts the swing on the second bounce at 279 and hits at 296. This is
a useful regression because the observer sees delayed samples and did
not decide using the bounce which the same tick subsequently resolved.

## A missed blade is a separate outcome

When an altered command leaves a short ball untouched, two bounces on
the same half can end the point. The CSV uses `double_bounce` only when
the far-side table event is followed immediately by a point for side 0.
It reports the last bounce tick, X and Z and leaves hit tick, elevation,
speed and top empty. A zero speed or zero spin would imply an observed hit.

For a candidate interaction check use a079f7d with native/engine d3eb84f
and native/ai plus src/ai 5e761b6. Trials 96–119 are the short taps.
All 24 original receiving commands used power 1 and spin −1. Twenty-three
bounced back on the same side first and one touched the net before
falling back. In the 5,544 altered commands, 376 yielded two bounces
without a receiving hit. At trial 98, power 0 and spin +0.3, the deciding
bounce occurred at 427. Keep these attempts in the denominator.

## Refine the short push

The coarse grid's best shared pair (0.2, −0.2) buffered 14 of 24
short taps on the combined candidate. Run `--push` on those same rows
to examine power 0.05–0.45 and spin −0.4–0 in 0.025 steps. The 6,936
variants buffered 15 trials at one or more settings. Power 0.25 with
spin −0.2 reached all 15, comprising zero of eight cut inputs, seven
neutral and all eight positive-spin inputs. This was an exploratory
search on the same seeds. It cannot establish a general policy.

| Version added to a079f7d | All landed / 360 | Short / 72 | Centre and lateral / 216 | Deep / 72 |
|---|---|---|---|---|
| None | 188 | 7 | 153 | 28 |
| Engine d3eb84f | 251 | 23 | 177 | 51 |
| Opponent 5e761b6 | 357 | 71 | 214 | 72 |
| Both | 331 | 48 | 211 | 72 |

These are placements after any net touch, using the [service study](service.md)
classification. Both together return all held short commands and lose
all short taps. In trial 112, both engine configurations with d3eb84f
receive at 361 with the same incoming velocity. The original opponent
chose power 0.27 and spin −0.18, giving upward exit speed 2.102 m/s.
The newer opponent chose power 1 and spin −1, giving −0.049 m/s. The
combined candidate's actual short and deep keyboard routes reproduced
seven and eight events respectively, both exactly through release WASM.

The new engine changed every one of the 120 cut commands to negative
travel-relative top on service exit (median −26.33 rad/s). All were
positive again just before reception (median +128.86 rad/s). Account
for the two bounces when choosing a receiving shot. An input label is
insufficient evidence of the spin currently on the ball.
