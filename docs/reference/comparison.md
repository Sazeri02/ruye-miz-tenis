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
