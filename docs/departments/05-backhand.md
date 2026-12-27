# Backhand movement review

Watch the racket elbow just after the ball leaves the blade. The player
keeps a bend while the forearm turns, then brings the hand back toward
the body. The paddle pose comes from the engine throughout the stroke.

Both clips compare `8f98c201` on the left with the revised motion on the
right. They use matched Chromium WebGL frames from the game. Cropping,
resizing and slow playback make the arm easier to inspect.

![Player in blue seen from the front and in profile, before and after](05-backhand.webp)

The pose inspector uses the match character and its diagnostic paddle.
Open `/tests/animation/pose.html?wasm&sweep=1` after building WASM and
starting the development server. The front and profile views show ticks
469 through 545 in steps of four, played at 10 frames/s. Contact is at
485. At 501 the blade still tracks the same ball while the elbow sits
lower and closer to the body.

![Match camera crop of the red player, before and after](05-backhand-match.webp)

The match view follows the [keyboard exchange](../reference/exchange.md)
on the production preview at `/?render=low` in a 1152 × 648 viewport.
The clock advances by 20 ms per sample. Tap Space at 120 ms and J at
1720 and 2560 ms. The crop shows matching presented ticks 556–681
at 10 frames/s. The fourth paddle event occurs at 601 and the next
frame in the clip is 604. The controlled clock cannot measure GPU throughput.

## Reference ledger

| Source | What it establishes | Use in this change |
| --- | --- | --- |
| [Cool court record](../reference/observations.json), live window at 2819 s | At 25 Hz, visible stroke windows span frames 12–14, 29–31, 39–42 and 51–54. Midpoint gaps are 680, 420 and 480 ms. | Check that recovery can be interrupted. Frame 60 shows point-end relaxation 240–360 ms after the last visible stroke. It cannot time an isolated backhand. |
| [Warm court notes](../reference/calibration.md#timing-and-movement), close-table window at 1500.20 s | Compact reach, forward lean and a reset. The separate replay has unknown playback speed. | Keep support under the crossing arm. The observations give no 3D wrist or elbow angles. |
| [Counter-loop annotation](../reference/calibration.md#one-annotated-backhand-counter-loop) | The author's 14.2 m/s racket speed has an unspecified measurement point. | No wrist speed or face orientation is inferred from the caption. |
| [Native return](../../native/engine/src/rally.cpp) | At 240 Hz the return aims for step 18 and stays committed for 33 steps. | The stroke can start uncoiling before the event. The projected stage cannot enter follow-through during the commitment. The paddle event sets the contact tick. |

The reference entries above come from the repository ledger. No original
video was accessed for this review.

## Authored choices

The full preparation starts 230 ms before the estimated hit and loads
most deeply at −80 ms. The shoulders finish at +125 ms and settle by
+290 ms. A tap from ready blends in over 48 ms. A second backhand during
follow-through or recovery gets 72 ms to reverse. Switching from another
active stroke keeps the 89 ms short-lead blend. Cancelling an incoming
prediction releases the pose over 100 ms without generating a hit.
Confirmed motion eases back onto the event clock over 190 ms.

The backhand supports the racket shoulder with up to 45 mm of lateral
shift and a forward drive scaled by 0.32 before the existing reach
adjustments. A 67 mm trial moved a planted ankle by 2.36 mm on moving
seed 60. Reducing the shift kept the active-rally ankle residual below
one micrometre in the standing and moving sweeps. The timings, distances
and regression tolerances are authored for this rig.

## Checks on release packets

Run `npm run release`, then
`ANIMATION_RELEASE=1 npm test -- tests/animation/backhand.test.ts`.
The test replays [the inspector commands](../../tests/animation/sweep.ts)
and samples the actual animation rig at 240, 60 and 30 Hz, aligned to
the paddle event. The table uses 240 Hz samples. Each cell shows the
pinned build followed by the revision.

| Return | Peak elbow angle, 0–100 ms | Peak elbow speed, 0–100 ms | Wrist travel, 0–100 ms | Peak elbow angle, 100–233 ms | Peak elbow speed, 100–233 ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Near, seed 1, tick 485 | 151.2° → 127.8° | 6.25 → 2.39 m/s | 0.826 → 0.760 rad | 151.2° → 118.3° | 2.75 → 2.36 m/s |
| Far, seed 4, tick 294 | 151.2° → 138.6° | 6.21 → 3.23 m/s | 0.665 → 0.624 rad | 151.2° → 123.5° | 3.89 → 2.46 m/s |

The angle is shoulder–elbow–hand, with 180° at full extension. Speed
uses successive elbow positions relative to the player. Wrist travel
sums the angular distance between consecutive hand rotations relative
to the forearm. The grip stays within one micrometre of the target.

These two compact returns do not bound all strokes. Wide seed 39 still
reaches about 151°. Wrist travel can move later in the stroke. On near
seed 1 it rises from 0.419 to 0.557 rad over ticks 510–525. The shared
arm solver, foot targets and physical racket path are unchanged.
