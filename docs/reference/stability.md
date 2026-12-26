# Compare controller builds on the same engine

Use two complete builds with the same gameplay code and a known
controller difference. The QA assembly script can apply a candidate
diff to an explicit base in a new local folder. Build both releases
before sampling. Keep outputs outside version control.

```sh
node tools/reference/pair.mjs "$COURT" "$PILOT" > "$PRIVATE/matches.jsonl"
python -B tools/reference/stability.py "$PRIVATE/matches.jsonl"
```

The first release supplies the authoritative game, including side 1.
A different WASM instance chooses input for side 0. No pose or contact
is injected. Run all four main/candidate combinations. To compare
multiple files pass them together to the Python command. Check the
reported omissions. Only the intersection of completed matches is
compared. Missing keys are relative to the union of supplied files.
The intended default coverage is levels 0–2 × seeds 1–8. A failed
run must be investigated before interpreting any partial totals.

Each eligible stroke after the serve requires the previous shot to
bounce correctly. Discard lets and exclude points with repeated actors
or coincident paddle ticks. Report pre-bounce and late terminal touches
separately. A terminal net failure means a net interaction followed by
no bounce on the intended side. A floor event by itself cannot tell
long from wide. Point totals vary with match length and are descriptive.

## Independent native check

For the same controller on both ends, compile the matching native tree.
Use GCC on Linux. Supply optional seed and pilot level after the binary
name for a single match. Every nonzero return invalidates that output.

```sh
sources=(native/{engine,ball,paddle,biomech,match,ai}/src/*.cpp)
g++ -O2 -std=c++17 -I native tools/reference/series.cpp "${sources[@]}" -o "$PRIVATE/series"
"$PRIVATE/series" > "$PRIVATE/native.jsonl"
node tools/reference/check-pair.mjs "$PRIVATE/native.jsonl" "$PRIVATE/matches.jsonl"
```

To locate a rejected tick, optionally link the observer. The two wrapped
symbol names depend on the C++ ABI. A changed signature requires review.
Each observer calls the production function once, returns its actual
status and prints the failed state to standard error.

```sh
flags=()
for name in $(awk '/^#define (CONTACT|RALLY)/{gsub(/"/, "", $3); print $3}' tools/reference/rejected.cpp)
do
  flags+=("-Wl,--wrap=$name")
done
g++ -O2 -std=c++17 -I native tools/reference/{series,rejected}.cpp "${sources[@]}" "${flags[@]}" -o "$PRIVATE/watch"
"$PRIVATE/watch" 19 0 > "$PRIVATE/one.jsonl"
```

With native/ai from 5e761b6 on 956c56e, seed 19 level 0 rejected tick
47,613 at 4–4 in game three. Native and WASM both stopped advancing at
47,612. An isolated ball step reported no surface contact. In the full
solver the side-0 blade and end edge alternated eight times, filling
all 16 slots. Replaying the failure produced identical diagnostics.
A successful level 1 seed 4 match was byte-identical with and without
the observer. Treat this as a contact regression case even if a later
controller chooses a different stroke and avoids that situation.

## Reproduce the edge collision without a match

```sh
sources=(native/{engine,ball,paddle,biomech,match,ai}/src/*.cpp)
g++ -std=c++17 -O2 -I native tools/reference/edge.cpp "${sources[@]}" -o "$PRIVATE/edge"
em++ -std=c++17 -O2 -I native tools/reference/edge.cpp "${sources[@]}" -o "$PRIVATE/edge.mjs"
"$PRIVATE/edge" > "$PRIVATE/edge.csv"
(cd "$PRIVATE" && node --input-type=module -e 'import init from "./edge.mjs"; await init()' > edgewasm.csv)
cmp "$PRIVATE/edge.csv" "$PRIVATE/edgewasm.csv"
"$PRIVATE/edge" --require-complete
```

The active paddle poses, ball and spin are numeric simulation measurements
from the failed tick. A stationary distant paddle replaces the inactive
one. The zero shift on side 0 reproduces the 16 alternating blade and
table contacts. The other cases are modeled perturbations. Rotate by π
around world Y for the opposite end, then move both active paddle poses
vertically by the same amount. Test 41 shifts per side from −2 through
+2 mm in 0.1 mm steps. On 956c56e, ten shifts on each side (−.6 through
+.3 mm) reject the step. Native and WASM CSVs matched. The optional
strict check exits 1 until every case completes with valid output.
This does not test the physical accuracy of any later fix.

## Return placement

```sh
node --test tools/reference/check-pair.mjs
node tools/reference/gates.mjs "$COURT" > "$PRIVATE/grid.jsonl"
```

Test 32 even seeds from 0 through 62 with near service at tick 1,
stationary feet and no second human stroke. The 135 combinations use
three X and three Z values (−.88, 0, +.88), three trim values (−1, 0,
+1) and five charge levels (.28 through 1 in increments of .18). The
keyboard mapping test reproduces each command within 1e−12 using
simultaneous directional keys and 0–360 ms space holds. The sweep
isolates the released command, separate from browser input scheduling.

In each row, short/neutral/deep are Z=+.88/0/−.88 and have 1,440
trials each. A return requires the receiver's shot to bounce on the
server's half before a further blade touch. The last two columns
restrict service to X=+.88 with 480 trials each.

| Engine / controller | Short | Neutral | Deep | Short +X | Neutral +X |
|---|---|---|---|---|---|
| 956c56e | 1399 | 1430 | 1440 | 439 | 470 |
| 956c56e / 5e761b6 | 1378 | 1420 | 1440 | 452 | 474 |
| 956c56e / 3ec2936 | 1440 | 1439 | 1440 | 480 | 479 |
| 9ee00e6 / 3ec2936 | 1440 | 1439 | 1440 | 480 | 479 |

The lowest charge at short depth landed 288, 254, 288 and 288 of
288 replies respectively. Under 3ec2936, the single failure on both
engines was seed 40 at neutral depth, +X, positive trim and full
charge. Its descending centre crossed y=.780 at about Z=1.376 m,
6 mm past the baseline. The same opponent on 956c56e passed the
Chromium keyboard cases with neutral short, topspin short and held
backspin deep. Recorded strike → landing ticks were 436 → 532,
442 → 542 and 399 → 516. Keyboard holds depend on browser scheduling.

### Validate clean long returns

```sh
g++ -O2 -std=c++17 -I native tools/reference/landing.cpp -o "$PRIVATE/landing"
node tools/reference/gates.mjs --floor "$PRIVATE/grid.jsonl" | "$PRIVATE/landing" --plane
```

Replay the actual outgoing state from the end of the receiving tick.
Only accept a floor event immediately after an isolated receiving blade
event. Require an unbroken descending bracket and agreement with the
native first-surface event type, tick and bracket endpoints. Index the
input by zero-based line number. On all four tested builds the clean
floor misses crossed the plane within the sidelines and past the end.
The native sub-tick Z differed from linear interpolation by at most
.067 mm. The 40 short +X misses on 956c56e had median overshoot
460.5 mm and the ten neutral +X misses 213.4 mm. Seed 40 with the
revised opponent overshot by 6.26 mm on both tested engines.

### Matched full matches

Controller columns identify the side-1 built-in opponent and the side-0
pilot. Rows include all 24 seed and skill pairs. Exclude repeated blade
points from the last three columns. The counts refer to reaching each
bounce-qualified hit including service.

| Engine | Opponent | Pilot | Scored | Excluded | Fourth | Fifth | Sixth |
|---|---|---|---|---|---|---|---|
|956c56e|956c56e|956c56e|1723|15|1127|1007|745|
|956c56e|5e761b6|956c56e|1808|2|706|399|156|
|956c56e|956c56e|5e761b6|1406|4|581|339|125|
|956c56e|5e761b6|5e761b6|1872|4|871|201|19|
|956c56e|3ec2936|3ec2936|1766|6|1401|959|797|
|9ee00e6|3ec2936|3ec2936|1927|11|1544|1129|924|

A separate historical test compiled only native/ai from each revision
against the same 956c56e native tree. Include that controller's header
root before the common native headers and link its sources instead of
the common AI sources. Compare only seeds and skills completed in all
six builds (956c56e, 792ed10, 27dc945, 1920eb8, 91778d4, 5e761b6).
Two pairs were omitted from all six. Seed 5 level 1 rejected tick 19230
under 27dc945 and seed 1 level 0 rejected tick 20574 under 91778d4.
The speed/height counter policy change from 27dc945 to 1920eb8 raised
fourth-shot net failures from 80/416 to 296/571 while fifth hits fell
from 188 to 136. This identifies a regression at the revision level.
It cannot isolate individual coefficients or compare identical ball
trajectories once decisions differ.

### Neutral brush

From each build, run `analog.mjs --pressure` then `signs.mjs` as in
the [service analysis](response.md). On 956c56e the 60 zero-trim
samples had median +70.47 rad/s of forward-axis-relative topspin.
With 9ee00e6 and 3ec2936 the median was −.045 rad/s, range −.293
to −.000007. These tiny negative values count as negative in the
strict sign check. The separate world X component had magnitude
below .00004 rad/s. Keep the distinction between numerical sign and
meaningful underspin. The clip annotations supply no signed axes.

## Scripted control sensitivity

From each build run the QA driver under Node 24. Use the same checkout
as the release, including the controls source and the QA driver.

```sh
node tests/qa/series.mjs --stress > "$PRIVATE/qa.log"
node tools/reference/driver.mjs . "$PRIVATE/qa.log" > "$PRIVATE/points.jsonl"
python -B tools/reference/control_report.py "$PRIVATE/points.jsonl"
```

The replay checks every completed game score and each terminal match
tick. Ignore an incomplete run. Split the point record by the four
control patterns in tests/qa/intent.mjs and by which side served. Each
pattern has 32 seeds. Match wins below are for the scripted near side.

| Engine / controller | Block −X | Block +X | Push | Drive | Total |
|---|---|---|---|---|---|
|956c56e|32|20|0|2|54|
|956c56e / 5e761b6|32|27|0|0|59|
|956c56e / 3ec2936|0|0|25|3|28|
|9ee00e6 / 3ec2936|0|0|0|3|3|

With 3ec2936 on its own, the push pattern won 487/1,350 points when
serving and 954/1,343 receiving. With 9ee00e6 as well, the same
pattern won 184/968 and 547/951 respectively. In eligible own-service
points the number reaching a fourth hit dropped from 484/1,303 to
183/967. The third shot ending directly on the floor rose from 427
to 539 cases. This shows dependence on the control pattern and
service model. Scripted timed swings do not measure human skill.
The profiles are tied to different seeds. Compare each pattern across
builds, not as a randomized comparison among strokes.
