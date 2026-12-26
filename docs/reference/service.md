# Return placement after a controlled serve

The measurements here describe the game. No serve success rate or
signed spin measurement was inferred from footage. We tested base
0b0176b with native/engine a7753ba and native/ai plus src/ai 32eb579.
The two additions were staged in a separate working copy.

Run after `npm run release` with the integrated engine and opponent.
Keep the individual traces outside the checkout.

```sh
node --test tools/reference/check-service.mjs
node tools/reference/service.mjs > "$PRIVATE/serves.json"
```

The sampler uses the exported 240 Hz WASM packet and resets for each
trial. Seeds 0 through 14 in steps of two start with the near player.
A single serve command at tick 29 reproduces the keyboard test's release
tick. No more inputs follow. This isolates reception from a subsequent
chosen swing. The stationary near blade can still touch the ball.

The 45 input combinations use 0, 180 or 360 ms equivalent hold, centre
or one of four digital directions, and −1, 0 or +1 spin intent. This
covers three charge levels per direction with normal depth-power coupling.
All 360 trials produced the two service bounces and a receiver paddle hit.
The outcome records the first subsequent non-net event. A table hit on
the sender's half counts as landed. A blade touch before the bounce
is ambiguous and classified separately.

| Direction | Trials | Landed | Receiver's half | Floor first | Blade before bounce |
|---|---|---|---|---|---|
| Short | 72 | 7 | 64 | 1 | 0 |
| Centre or lateral | 216 | 153 | 56 | 6 | 1 |
| Deep | 72 | 28 | 0 | 43 | 1 |

Short and deep inputs change both service depth and power. Median far
bounce Z was −0.659 m for short commands and −1.055 m for deep commands.
The receiver made contact in every case. The measured problem concerns
return placement. The evenly weighted grid is a diagnostic and cannot
estimate the success rate of typical human players.

## Sign convention and event timing

In the game's right-handed frame Y is up and angular velocity is in
radians per second. Let horizontal travel speed be `hypot(vx, vz)`.
Compute the top component as `(wx*vz - wz*vx) / hypot(vx, vz)`. Positive
means a downward Magnus component since the solver uses angular velocity
cross velocity. Motion parallel to the rotation axis contributes zero.
If horizontal speed is negligible the axis is undefined. Do not use the
sign of X spin alone when players reverse travel direction.

The observer stores the last completed tick before an event and the
first completed tick including the event. The physical instant lies
within this 4.17 ms bracket. Multi-event ticks are left unassigned.
The numbers below are medians in rad/s, across 120 trials per intent.
These represent modeled spin. The original counter-loop annotations
give spin magnitudes without a calibrated axis.

| Spin intent | Serve exit | After bounce 1 | After bounce 2 | Before reception | Return exit |
|---|---|---|---|---|---|
| −1 | +51.55 | +187.44 | +156.69 | +154.09 | +7.39 |
| 0 | +80.34 | +187.02 | +158.61 | +155.65 | +25.66 |
| +1 | +109.13 | +186.71 | +160.30 | +157.10 | +27.49 |

All 360 serve exits and all 360 pre-reception samples had a positive
top component. A −1 command reduced topspin without reversing its sign
in this grid. For the centred tap at seed zero, the −1 exit had
`vz = −5.974 m/s` and `wx = −50.669 rad/s`, which is positive topspin
in the travel frame. The same trial's return exit was −8.82 rad/s.
Review actual blade-relative slip before assigning a backspin animation
or inferring incoming spin from the opponent's command.

## Low contact and launch direction

Run `node tools/reference/service.mjs --summary`. The low group uses a
rubber contact point at or below 0.9325 m on the receiving hit, equal to the net
top plus one radius. This groups similar contact heights. The ball may
still rise to clear the net. We measure the elevation of the outgoing
velocity on the first completed tick, positive upward. Net first counts
the next physical event even if the ball subsequently lands.

| Serve aim | Low contacts | Median point Y | Median launch elevation | Net first | Landed |
|---|---|---|---|---|---|
| Short | 20 | 0.892 m | +3.37° | 2 | 0 |
| Deep | 4 | 0.930 m | +14.52° | 0 | 0 |

No centre or lateral serve reached this low group. Eighteen of the
20 short cases bounced back on the receiver's half without touching
the net first. The other two clipped the net first and also fell back.
All four deep cases reached the floor first. Adjusting all low contacts
toward a higher angle could compound the deep misses. Review the outgoing
speed, elevation and remaining distance together. These cases were
selected by commands and contact height and do not establish causation.

## Validate the first surface event

Compile the replay checker against the same ball solver as the release.
The exported rows contain trial index, first expected surface, elapsed
ticks and the position, velocity and angular velocity immediately after
the receiving tick. Redirection keeps diagnostic data outside the tree.

```sh
g++ -std=c++17 -Wall -Wextra -O2 -I native tools/reference/landing.cpp -o "$PRIVATE/landing"
node tools/reference/service.mjs --launch > "$PRIVATE/launch.txt"
"$PRIVATE/landing" < "$PRIVATE/launch.txt" > "$PRIVATE/first-surface.txt"
```

Discard partial output on failure. The replay uses the native ball solver
without player motion. Only trials whose next event is a table, net or
floor contact qualify. The replay reproduced both event type and tick
for all 359 such trials, including 187 clean landings, 23 receiver-side
bounces, 104 net touches and 45 floor crossings. The other trial hit a
blade before any surface. This checks serialization and timing against
the same model. It is not an independent verification of real ball physics.

## Test the sensitivity of the first landing

Run `"$PRIVATE/landing" --sweep < "$PRIVATE/launch.txt"`. After confirming
the original first surface and tick, the checker varies initial elevation
by −15° through +15° in 0.25° increments. Initial speed, horizontal
heading, position and angular velocity are fixed. For each trial the last
two columns give the number of eligible samples and the smallest signed
change by magnitude, with negative values preferred for equal magnitudes.
An eligible sample first hits the opposite tabletop with its centre
projection at least 50 mm inside the sidelines, end line and net. This
buffer is an analysis choice. A legal edge ball may fall outside it.

Of the 20 short low-contact cases, all required a positive change.
The median nearest tested change was +7.75°, spanning +5.50° through
+15.00°. All four deep low-contact cases required a negative change,
with median −6.75°. Two concrete checks for opponent and engine review
both use seed zero and centre lateral aim.

| Short/deep | Equivalent hold | Spin intent | Trial | Original first surface | Nearest sampled change |
|---|---|---|---|---|---|
| Short | Tap | +1 | 112 | Own half after 47 ticks | +12.00° |
| Deep | 360 ms | −1 | 312 | Floor after 193 ticks | −7.25° |

The sweep changes ball velocity in an offline copy only. These are launch
sensitivities. A real racket rotation also changes speed and spin, so
do not directly transfer these degrees to the paddle. Recheck the
original control sequences through full contact physics after tuning.

## Check the ball centre separately

A paddle event stores the point on the rubber. The centre at collision
is one radius away along the normal. Neither is the same as the completed
tick's position. To compare them, export the same single-event trials
and run the native contact observer from an integrated Bash checkout.

```sh
g++ -std=c++17 -O2 -I native tools/reference/contact.cpp native/{engine,ball,paddle,biomech,ai,match}/src/*.cpp -o "$PRIVATE/contact"
node tools/reference/service.mjs --contact > "$PRIVATE/contact-input.txt"
"$PRIVATE/contact" < "$PRIVATE/contact-input.txt" > "$PRIVATE/contact.csv"
```

All 360 native replays agreed with the WASM event point, completed ball
state and independent call to the swept contact routine within 1e−8 SI
units per vector. The observer also verifies a 20 mm contact radius.
Centre Y minus point Y ranged from −2.806 to +1.298 mm. The threshold
in the summary refers explicitly to the rubber point. Replacing it with
the sphere centre adds trial 354, with point Y 0.933108 m and centre Y
0.931689 m. This makes 21 short low returns onto the receiver's half
and four deep low returns to the floor. Neither median nearest launch
adjustment changes. Discard partial CSV on any failed consistency check.

## Receiving blade at impact

The same observer records the last receiver swing command, model surface
velocity at contact and upward elevation of the outward contact normal.
`offset_ms` is the offset within the receiving tick. `slip_y` is the
vertical component of estimated tangential ball surface velocity relative
to the blade, in m/s. It uses the free-flight state at the contact offset.
It is a diagnostic estimate because the swept solver interpolates the
short trajectory. Command power and spin are dimensionless.

All 360 contacts had a full rubber-face weight, with no rim weighting.
Among the 21 short low cases selected by centre height, eight commands
had power 0.27 and spin −0.18 and the remaining 13 had power near 0.779.
All four deep low cases used power near 0.779. The median gap from the
receiver's command tick to the contact tick was 17 ticks in each group.
There is a useful distinction between the two seed-zero probes.

| Trial | Swing tick | Hit tick | Normal elevation | Blade Y speed | Blade Z speed | Estimated vertical slip |
|---|---|---|---|---|---|---|
| 112 | 343 | 360 | +2.03° | +0.33 m/s | +2.30 m/s | −4.52 m/s |
| 312 | 278 | 295 | −4.97° | +1.84 m/s | +3.58 m/s | −3.90 m/s |

In the short case an upward normal alone did not ensure clearance.
In the deep case a downward normal still produced an overshoot. Inspect
the upward blade speed and incoming velocity with the normal rather
than treating a face angle as an outgoing ball angle.

## Verify the keyboard routes through the browser

After the integrated release build, run the development observer and replay
its first point with the production WASM artifact from the same checkout.

```sh
for route in short deep
do
  node tools/reference/exchange.mjs "$route" > "$PRIVATE/$route.json"
  node tools/reference/service.mjs --verify "$PRIVATE/$route.json"
done
```

Both routes use seed zero without movement or an intentional return.
The short route holds ArrowDown and E while tapping Space. The deep route
holds ArrowUp, Q and Space for 360 ms, releasing Space first. The release
clock can differ from the fixed tick used by the parameter grid. The
verifier uses the sampled command and actual release tick, compares all
events through the first point or let, and checks position differences
within 1e−8 m. Keep the trace and diagnostic output private.

The short browser release occurred at tick 29. Reception at 360 was
followed by a receiver-side bounce and point at 407. The deep release
occurred at 116. Reception at 382 was followed by a floor hit and point
at 575. At their respective release ticks both traces reproduced all
seven event types, actors, ticks and positions exactly in WASM. The
intervals relative to release match trials 112 and 312. They include
service bounces, so they cannot supply live alternating-stroke targets.
