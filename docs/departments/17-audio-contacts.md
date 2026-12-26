# 17 · Contact dynamics

All measurements below refer to synthesized signals or published engine
snapshots. Listening used the original game mixer at the Chromium entry
point, with no microphone or media inputs. A local composite adds the
engine at e7eff58 and AI at 84634f1 to the cf14115 integration with
the movement changes from PR #27.

## 1 · Compression continuity

Across 8.999 and 9.001 m/s the prior velocity switch introduced 34.49%
relative RMS difference on a blade, 33.35% on the table and 18.68% on the
floor. The faster hit was up to 0.73 dB quieter. Interpolate matched modal
seeds under a smooth speed envelope. Chromium continuity() measured 0.065%,
0.058% and 0.032% respectively. All power changes were below 0.001 dB.
The integrated build and 25 audio tests passed. A recorded synthetic
Space + D exchange produced two paddle, three board, three shoe, one floor
and one crowd source. Peak −13.5 dBFS and mean −42.0 dBFS after Opus
and mono conversion. The board and blade were close in level. Next
distinguish a grazing bounce from a hard downward strike at equal speed.
