# Offline reference analysis

Keep source video, images, paths, identifiers, detailed working files and logs outside the checkout.
Review numeric output before including any summary here. These Python tools are offline
research utilities and have no runtime dependency in the browser.

## Decode every video frame

Run from the repository root with Python 3.12. Use a local input and a private working directory.

```sh
python3 -m venv ../analysis-env
. ../analysis-env/bin/activate
python -m pip install -r tools/reference/requirements.txt
python -B tools/reference/test_reference.py -v
python tools/reference/analyze.py "$VIDEO" > "$PRIVATE/summary.json"
python tools/reference/analyze.py "$VIDEO" --frames > "$PRIVATE/frames.csv"
```

The summary reports coded dimensions, sample aspect, stream time base, average rate,
declared and decoded frame counts, first and last video presentation times, distinct
frame intervals and candidate cuts. Container duration can include audio beyond the
video. The video span excludes the final frame duration. Decoded duration includes it
only when known. Missing or non-monotonic timestamps and mismatched declared counts
fail the scan. Discard partial CSV if the process fails.

CSV frame numbers start at zero. Multiply integer PTS by the stream time base for
presentation seconds. Elapsed time is relative to the first video frame. Adjacent
frame intervals, including variable cadence, are measured directly. Never substitute
frame number divided by nominal frame rate.

The 160 × 90 grayscale proxy yields display-code percentiles and change from the
previous frame. Candidates require mean absolute change ≥18 and ≥35% of pixels
changing by ≥24 levels. Repeated thumbnails indicate identical downsampled arrays.
Flashes, wipes, pans and static scenes can confuse these heuristics. Review shot
boundaries and playing intervals manually. Grayscale values depend on transfer
function, conversion, exposure and grading. They cannot establish physical illuminance.
