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
