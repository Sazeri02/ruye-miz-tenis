# Reading the rally

Use the exports from `src/design/index.ts`. Call `resolveSettings(saved, isPractice)`
before a session. The default is club difficulty and right-handed play with review only
between points. Live instruction is opt-in for practice. Pass the resolved difficulty
to `opponentTuning` for opponent calibration targets. Difficulty never changes the ball,
contact rules, score or the human player's input window. Avoid changing it mid-match.

After a point, call `reviewOpportunity({ heightM, setupMs, marginM })` with contact
height relative to the net, available preparation time and intended clearance to
the nearest edge of the receiving half. Skip review when these measurements are missing.
The result compares three actions.

| Action | Reward | Cost | Coaching cue |
| --- | --- | --- | --- |
| Contain | Time to reset | Low pressure | Shorten the stroke and play through the middle. |
| Drive | Take initiative | Needs balanced preparation | Meet the ball in front and leave room inside the line. |
| Finish | Maximum pressure | Slowest recovery | Commit on a high ball when set and aim inside the corner. |

Each shortfall from a tactic's targets contributes a bounded cost. Multiply the remaining
margins together so a severe timing error cannot be offset by a generous target.
Discount the pressure by that result, subtract a risk penalty and allow for recovery.
The highest value is the suggested action. These are original coaching heuristics.
They never determine whether a shot lands or change a player's inputs. The native engine
retains authority over outcomes. Validate the coefficients in play before treating
the model as representative of human decisions.

## Session API

The app registers `createModule(ctx)` once. A menu or coach can retrieve the same
instance via `designFor(ctx.root)`. Call `configure(saved, drill)` at the start of a
block and `configure(saved)` to return to a match. Use `read()` for a detached view
of settings, opponent targets and practice status. No DOM, renderer or input ownership
is required. The adapter listens to the ordinary studio event stream.

A playable feed begins when a far serve or stroke bounces on the near half. Evaluate
the first bounce after the near player's stroke. Use world coordinates in metres
for the returned target. No visible target is necessary if guidance is off.
Each block has ten chances. Depth needs seven hits in the deep central zone.
Touch needs six first bounces within 48 cm of the net. Switch needs five deep
alternating corners and mirrors the starting side for left-handed players.
A switch miss still advances the target. These drills test placement only.
