
# 17 · Playback verification

## 1 · Production signal

The shared browser check exercises rendering, but a disconnected audio
bus could still pass. Run `node tests/audio/live.mjs` after the release
build to monitor the actual output without a microphone, files or a second
audio path to the device. On the calibration build both channels became
audible only after activation (RMS 0.00242 and 0.00277 on the first
passing frame). Adding `--play` on the e7eff58 / 84634f1 composite
detected a Space-driven rise in peak from 0.0106 to 0.268. This first
version exits on the first loud peak. Next discriminate the hall, UI and
court so a spurious transient cannot satisfy the serve check.
