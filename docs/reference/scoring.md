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

## Check observed packet usage

For a matching QA run and release, enable the optional recorder.
It stores only the counts of physical events, serves and umpire
awards for nonempty submissions. In this section a submission means
a populated WASM event packet at one simulation tick.

```sh
node tests/qa/series.mjs --stress > "$PRIVATE/qa.log"
node tools/reference/driver.mjs . "$PRIVATE/qa.log" --slots > "$PRIVATE/packets.jsonl"
python -B tools/reference/pressure.py "$PRIVATE/packets.jsonl"
```

The Python tool reconstructs expected slot counts from individual
physical records, point winners, lets, deuce and best-of-five match
progression. It compares each recorded packet with this reconstruction.
For older traces without `slots`, the report contains inferred counts
only and `verified_packets` is zero. An incomplete match or duplicate
seed and pilot-level pair is rejected. Successful traces exclude any
matches that fail before completion. Use the isolated fixtures above
to retain coverage of those failures.

All 311,201 nonempty packets matched in four 128-match QA sweeps.

| Engine / opponent | Verified packets | Maximum occupied slots |
|---|---|---|
| 956c56e | 81,387 | 5 |
| 956c56e / 5e761b6 | 65,636 | 9 |
| 956c56e / 3ec2936 | 82,985 | 7 |
| 9ee00e6 / 3ec2936 | 81,193 | 4 |

In another 144 completed pilot matches with no direct slot recording,
inferred occupancy peaked at four. No successful sample in either set
exhausted the three-slot award reserve.
