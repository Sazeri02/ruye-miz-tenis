
# 17 · Support changes on the integrated court

## 1 · Deceleration

The native motion update in c79e832 no longer transfers to the opposite
shoe when the projected speed will fall under 0.15 m/s within 30 ms.
On a 473fda2 integration build the previous estimator produced 114
sounds for 104 support changes. Estimate along-track acceleration from
successive V1 velocities. All 104 timings now agree. The browser net
case retained five shoes, ten physical contacts and one reaction.
A broader check including the mirrored court gave 19 lateral sign
errors in 192 alternating contacts. Next check how the athlete reloads
a foot on a depth reversal. Release and 49 audio tests passed after
syncing to a079f7d.

## 2 · Depth reversals

Extend the native comparison to both ends and the sign of the primary
foot's offset. Approximate retained lateral loading from acceleration
and the support interval. Sign errors fell from 19 to zero in 192
alternating steps and all 208 event times matched. A production Space
and D audition on the preceding build heard three shoes between two
blade hits (−4.96 and +4.65 dB right/left). The new Vite tape route
matched all eight physical cues, three shoes and one reaction. Type
check and 49 audio tests passed. Fixed stance width left up to 75 mm
of lateral error. Next measure pressure changes in a wider stance.

## 3 · Stance width

A constant 285 mm half-width missed the native stance by 12.64 mm on
average. Track transient lateral and depth bracing, retreat velocity,
and the slower relaxation of the stance. Across the same 192 transfers
the mean absolute error fell to 0.163 mm and maximum to 4.70 mm. These
are offsets against the native stance target, not actual shoe vertices.
All 49 checks, type check and the Vite skim exchange passed. Tick 494
gave the grazing tape contact, with three shoe sounds in this point.
A separate six-speed audition had a 12.3 dB jump in the slip window
from 2.74 to 2.76 m/s. Next remove the binary grip change.

## 4 · Adhesion

The hard shoe variant used to trigger all at once above the crossover
threshold. Blend aligned variants by lateral speed and deceleration.
At 24 kHz the 46–125 ms slip window changed by 0.3 dB across 2.74
and 2.76 m/s, down from 12.3 dB. The six-speed browser audition kept
the highest speed at −38.1 dBFS in the same window. Type check, 50
audio tests and the Vite drive route passed with seven physical cues,
three shoes and one reaction. A centred split landing still gave a
perfectly correlated attack from one foot. Next separate the two
contact positions without doubling scheduled sources.

## 5 · Split landing

A split-step used to produce one centred mono attack. Project two
contact points, combine separate sole seeds with a 6 ms source stagger,
and normalize their energy within the same scheduled voice. The stagger
is a sound design choice, not a measured difference in foot timing.
In the browser A/B the first 12 ms correlation changed from 1.000 to
0.884 while 120 ms RMS changed from −45.53 to −45.54 dBFS. Folding to
mono cost 0.265 dB. All 52 audio checks and build passed. A production
player-camera exchange had three shoe cues, two blade strikes, three
bounces, one floor sound and one reaction without browser errors.
The split uses pre-panned channels, so its downstream pan control reads
zero. Next verify the combined release and compare hall decay across
sample rates.
