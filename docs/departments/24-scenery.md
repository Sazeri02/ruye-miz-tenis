# Static scenery submission

The wide tournament view looks below the lighting grid. Three's default sphere
for the whole grid reaches into the picture, so the opening shot used to submit
403 pieces of truss hardware and 40 strip diffusers. Opposite stands present
a similar problem. A single sphere can enclose the court between two props.

## Reproduce the comparison

Run the root README build first. Use Chromium with WebGL 2 enabled.

```sh
node tests/perf/scenery.mjs
PERF_RENDER=medium node tests/perf/passes.mjs
npm run test:entry
npm run test:pause
npm run test:recovery
```

Set `PERF_CAPTURE` to a path prefix outside the checkout to save the before and
after PNGs. The scenery check opens fresh tabs on the Vite entry with the same
release WASM. The control tab stubs only the scenery module. Each tab stops at
the first presented tick. The test checks for a lit frame, hashes the complete
WebGL RGBA readback, and compares presentation counters and vertex uploads.
The active pass check measures five later submissions and includes shadows.
Neither diagnostic is a frame-time benchmark.

## Observed first submission

Chromium 156.0.8078.79 on Linux, ANGLE Vulkan SwiftShader, Three r180, DPR 1.
Control and optimized RGBA matched in each pair. First-frame counts include
renderer setup work. Bytes count typed views passed to the three-argument
`bufferData(ARRAY_BUFFER, view, usage)` overload on the app canvas. They exclude
index buffers, textures, subsequent updates and driver overhead.

| Camera and viewport | Draws | Triangles | Vertex uploads | Uploaded bytes |
| --- | ---: | ---: | ---: | ---: |
| Broadcast 960×540 | 113 → 109 | 185,059 → 177,531 | 269 → 258 | 3,260,496 → 3,224,692 |
| Portrait 390×844 | 53 → 47 | 56,439 → 47,219 | 192 → 177 | 1,937,160 → 1,888,740 |
| Player, graphite 640×360 | 71 → 68 | 78,011 → 71,587 | 233 → 224 | 2,018,752 → 1,983,100 |
| Court 640×360 | 71 → 68 | 70,848 → 64,340 | 233 → 224 | 2,018,524 → 1,982,872 |

## Later submissions

Compared with `8f98c201`, the medium pass capture at 960×540 (768×432 drawing
buffer) averaged 96 → 92 draws and 184,855 → 177,327 triangles across five
submissions. All 25 shadow draws and 66,634 shadow triangles per frame remained.

A separate Playwright check loaded both production builds at
`/?controlMode=tap` with the same WASM and pressed Space after tick zero.
The 640×360 viewport follows the size in the
[reference ledger](../reference/observations.json). Capture used a stepped
15 Hz display clock for repeatability. All 16 paired submissions through tick
235 matched in WebGL readback and browser screenshots, including after the
buffer resized to 512×288. Each submitted four fewer draws and 7,528 fewer
triangles.

The savings depend on framing. A later shot can bring a hidden object into
view and trigger its first upload. These measurements establish no hardware
GPU time or mobile frame-rate improvement.

## Integration limits

The performance module installs scene hooks only for a bound presenter with
unused scene callbacks. Three invokes the first hook after updating the camera
and object matrices, before projecting objects or uploading instance data.
The next hook restores the original state. Interruption, unbinding and teardown
also restore any pending edits and drop the cached bounds.

Only the listed static boxes and cylinders qualify. The lighting grid uses one
local box per batch. Small arena batches get per-instance boxes. A partially
visible draw keeps everything through the last possible visible instance to
preserve draw order, instance IDs and colours. The 0.1 mm padding is a numerical
margin in local scene units. It has no relation to the reference camera fit.

Keep animated objects and shadow casters out of the list. The 128-instance
cutoff follows `ArenaLOD`. Recheck the boundary when changing its bank rules.
Custom materials, edited attributes and secondary cameras keep their normal
draws. The renderer, lighting and arena modules retain all GPU resource ownership.
