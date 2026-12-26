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
