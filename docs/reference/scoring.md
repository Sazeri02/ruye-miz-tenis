# Check event capacity at the end of a rally

The [edge case](stability.md) has two distinct failure modes. A
contact step can run out of iterations. A completed step can also
leave too little room to record a game or match. Check them separately.

## Check the rules adapter

```sh
sources=(native/{engine,ball,paddle,biomech,match,ai}/src/*.cpp)
g++ -O2 -std=c++17 -I native tools/reference/score_edge.cpp "${sources[@]}" -o "$PRIVATE/score"
"$PRIVATE/score" > "$PRIVATE/score.csv"
"$PRIVATE/score" --require-complete > "$PRIVATE/strict.csv"
```

Use assertions. The report command records accepted physical steps.
The strict check also requires that no physics step be rejected and
that all three decision contexts fit in the original packet. It fails
on 956c56e. The contexts are controlled rules states created through
the public match actions. Each actor is allowed to return a service
after its receiving bounce. The first scenario starts at 0–0. At
10–0 a new award for the leader takes a game, and in the best-of-one
case also the match. Compare two paths on copies of the state.

* Publish the full physical event list through the rules adapter.
* Feed one event at a time into a fresh copy of the adapter, stopping
  at its first decision. Compare all appended awards and final scores
  on cases where the full list succeeded.

On 956c56e, 20/82 physical steps failed before scoring. Of the 62
completed steps, one height on each end (−.7 mm shift) produced 15
physical events. The point fit. The game and match contexts overflowed
on each side. All 186 decisions in the second path occurred at event
two. At most five slots were needed to record the decisive prefix and
awards. All 182 accepted full-packet decisions agreed. This test uses
the adapter's transaction behavior and does not change the live umpire
loop. It cannot infer final ball state after rejected physics.

In the original failed rally the last accepted side-0 bounce was at
tick 47612 near (.731, .780, 1.367) m. The diagnostic observer in
`rejected.cpp` checked an independent copy of the live rules. The next
two provisional events would imply 4–5. The authoritative score
remained 4–4 because the full integration step failed.
