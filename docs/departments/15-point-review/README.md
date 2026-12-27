# Last-point replay

After a scored rally, press **Esc** and choose **Replay last point** before the next serve. The match result menu also offers the final stroke when the recording is complete. **Back** or **Esc** returns to the menu. Use **Resume** to continue a paused match.

- **Contact** jumps to the final paddle event. **Bounce** appears only for a recorded table event strictly between that contact and the decision.
- Drag the timeline to pause at a position in the edit. **−** and **+** or the left and right arrows move to adjacent 240 Hz simulation ticks.
- The multiplier is source seconds per playback second, rounded to three decimals. The offset is source time relative to the paddle event tick, rounded to whole milliseconds. The decision badge shows the winner and the awarded points or games. Compact screens omit the numbers.
- The [reference ledger](../../reference/calibration.md) leaves the observed replay speed unknown. The existing 0.8× approach, speed-dependent close-up and 0.65× follow are editorial choices. The event tick is the available timing precision.

The host retains up to four seconds of decoded rally snapshots plus the decision. It needs a continuous segment from contact through the last rally tick. It discards a let, reset or superseded point. The camera and scene sample the same source time while the live game is held. Ball and paddle positions come from adjacent snapshots. The body rig is solved from recorded inputs and contact cues, and relative print rotation uses recorded spin. Secondary motion such as cloth can vary on a seek. No event is sent back to gameplay, statistics or audio.

## Chromium captures

These are screenshots of the production entry with a Space serve in an exhibition. The two pause shots show the same score at different pause ticks. The base revision was `8f98c201edb4231c794522815c82e2116dfdd114`.

| Before, tick 560 | After, tick 548 |
| --- | --- |
| ![Original pause menu](before.jpg) | ![Pause menu with replay action](menu.jpg) |

| Final paddle, tick 307 | First subsequent bounce, tick 397 |
| --- | --- |
| ![Replay at contact](slow.jpg) | ![Replay 375 ms later](bounce.jpg) |

[Portrait contact at 390 × 844](portrait.jpg)

## Reproduce

After the README build steps, run these from the repository root. Set `CHROME` if Chromium is outside `/usr/bin/chromium`. An optional `CAPTURE` prefix writes screenshots into an existing directory.

```sh
npm test -- tests/broadcast
npm run release
CAPTURE=/tmp/replay- node tests/broadcast/point.mjs
node tests/broadcast/visibility.mjs
PORTRAIT=1 SCAN=1 node tests/broadcast/replay.mjs
```

The first browser check drives the release UI with a stepped display clock and independently observes the native event packets. The visibility check projects three WASM rallies through the replay rig at five viewport sizes. It ray-tests the animated athletes at 30 samples per edited second using estimated control margins. The final check exercises the existing native replay cursor in the separate browser fixture.
