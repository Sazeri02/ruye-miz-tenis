# Check simulated exchanges against a reviewed shot

Use the C++17 sampler only in an integrated checkout containing the engine, ball,
paddle, movement, AI and match implementations. It drives side 0 through the public
input command with a seeded AI pilot. The engine retains control of the other
player, rules, shot planning and all contacts. This is an offline test of
simulation output. No input comes from recorded players.

```sh
g++ -std=c++17 -O2 -I native tools/reference/match.cpp native/{engine,ball,paddle,biomech,ai,match}/src/*.cpp -o "$PRIVATE/probe"
"$PRIVATE/probe" 1 2 > "$PRIVATE/elite-1.csv"
```

Run from the repository root using Bash. The first argument is the unsigned
match seed. Level 0 selects club, 1 advanced and 2 elite for side 0. Keep one
completed match per CSV. Discard output on any nonzero process exit. Each row
records one paddle event with its serve tick, event tick, side, event speed
and both players' X/Z positions at the end of the tick. The first contact
after a toss is the service.

Run `python -B tools/reference/compare.py "$PRIVATE"/elite-*.csv` to aggregate
completed traces. The program groups by match and serve tick. A gap starts
no earlier than reception, ends on the other side's next contact and excludes
the serve flight. The three reported percentiles weight each eligible gap
equally. Avoid duplicate files or overlapping traces.

Each run of four alternating non-service contacts is compared with the live
stroke windows in [the observations](observations.json). Either side may start.
For each phase, subtract the simulation event time from its reviewed time
interval. A common offset exists exactly when all resulting intervals intersect.
The minimum expansion is half the positive gap between the largest lower bound
and smallest upper bound. It expands both ends of every interval equally. The
test holds playback speed fixed and uses rational timing before rounding.

These sequences overlap and are not independent samples. An apparent stroke
phase may differ from the physical impact even outside its stated bracket.
A mismatch identifies a case to inspect. One short sample cannot establish
a target distribution or justify slowing every stroke.

For each event the sampler also holds the X/Z minima and maxima of both roots
from the preceding event to the current event, inclusive, across every tick.
Four-stroke windows pool only the last three intervals. Values describe
positional range, not distance travelled or which foot was planted. X means
cross-court, Z means depth at both ends. Screen side depends on camera choice.

Each file must have a unique seed and skill pair within one run. To limit the
influence of matches with long exchanges, the program also reports the best
alignment per match and counts matches with at least one eligible window.

## Integrated snapshot results

The following figures are from separate departments staged together in a
temporary checkout. The revisions tested were engine 879b147, AI 89c5e1c,
biomechanics eafbaf2, ball f211bfe, paddle ee23263, rules c8f9f24 and contracts
48e0af8. We used seeds 1 through 8 for each skill and the program above.
These are properties of this build and these opponents.

* All 24 matches produced eligible windows. Of 5,252 paddle events, 2,252
  alternating gaps met the comparison rule. The 5th, 50th and 95th percentiles
  were 87, 111 and 121 ticks (363, 463 and 504 ms rounded).
* No match had a common offset covering all four reported phases. The best
  of the 274 overlapping sequences required 56.25 ms of expansion at each end.
  Taking just the best in each match gave a median of 63.54 ms. The reviewed
  exchange begins with a longer gap than many of these simulated strokes.
* Median X excursions were 0.421 m and 0.400 m for the two players. Median Z
  excursions were 0.037 m and 0.029 m. Even the 95th percentile Z excursions
  were only 0.061 m and 0.050 m. For movement and AI review, try a deliberate
  deep defensive return and check whether the retreat, plant and recovery
  can occur. The source provides no numerical target for this distance.

## Browser measurement cross-check

A temporary Vite fixture fed the elite seed-1 native trace to animation
04511f6, characters 16f066b and broadcast fa3865e with the architecture
calibration table, paddle geometry and fallback lights from 48e0af8.
It used a 60 Hz pose update and sampled 80 frames at nominal 25 Hz from tick
63,990, rounded to nearby presentation frames. We inspected the Chromium
WebGL rendering and compared projected skinned vertices against a 640 × 360
depth-tested object mask. This bypassed the WebAssembly bridge and final arena.

Only 47 samples were live sideline shots. For those frames median visible
height was 31.94% and 32.78% respectively, above the rough 25–30% estimate.
The two athletes' median ground-root to head-joint-plus-14-cm projections
were 27.36% and 27.57%. The nearest shoe extends below the root's screen
position. Projected mesh bounds differed from the mask by under 1 px in
vertical extent. Compare equivalent landmarks before changing the lens.
The ball covered 4–9 mask pixels per frame. A mask establishes geometric
coverage only. Lighting, background contrast and motion blur affect visibility.

## Repeat after engine and opponent updates

Using the [second staging](exchange.md), we repeated the 24 native
matches at the same seeds and skills. Of 6,565 physical paddle events,
three adjacent pairs within a service belonged to the same player.
Their gaps were 3, 14 and 19 ticks. The comparator retains both markers
in the contact total and excludes all gap and four-hit comparisons
touching either endpoint. The original 24 matches had no such pairs.

This removed three previously eligible gaps and one window on the newer
build. The remaining 2,919 gaps had 5th, 50th and 95th percentiles of 86,
107 and 117 ticks. None of the 391 windows fit the complete reviewed
sequence. Median best expansion per match was 66.88 ms. Median lateral
root ranges were 0.102 and 0.106 m and median depth ranges were 0.026 and
0.024 m. These opponents now produce many close, short movements. The
source includes larger defensive steps. Check wide defensive scenarios
separately before drawing conclusions about the movement system.
