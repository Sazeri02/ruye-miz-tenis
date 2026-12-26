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
