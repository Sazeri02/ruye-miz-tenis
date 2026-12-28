# 14 · Garment motion

The presentation module exports `createModule(ctx)` through `src/cloth/index.ts`.
Run its frame hook after the rig is posed. Set `mesh.userData.cloth` to
`'jersey'`, `'sleeve'` or `'shorts'` on an independently animated Y-up mesh.
For direct ownership, use `bindGarment(mesh, kind)` and call `update(dt)` in
seconds, `reset()` on replay cuts and `dispose()` at teardown. Choose one
binding method. The simulation never writes engine state.

The authored mesh includes gravity in its rest pose. Acceleration of the
world transform, including angular changes about a parent joint, drives
a damped local Verlet simulation. The upper attachment stays fixed. A
per-particle normal constraint stands in for the body under the cloth.
It assumes the garment fits and does not model self-contact or arm-to-torso
contact. The mesh must use fixed positive scale. Tunings are design values.
No footage measurements were available for calibration.

## Iteration record

Run `npm test -- tests/cloth` and `npm run build`. The fixture in
`tests/cloth/fixture.ts` mounts a minimal shoulder and torso rig. Browser
inspections use the Vite root and load that fixture in Chromium with WebGL2,
a hemisphere light and two directional lights. Timings are measured CPU
updates on this host, excluding rendering. The initial app only displays
its revision and tick rate, so these are isolated integration checks.

1. No garment response in baseline 103eb86. Added welded mesh constraints,
   motion sampling, rendering updates, recovery, cleanup and fixture. Build and
   five tests passed. Over 480 browser frames the shirt reached 27.05 mm against
   a 33 mm limit. Left-front and right-rear views revealed a smooth tube with
   barely visible bias folds and a detached looking open sleeve. Next, exercise
   an anatomical silhouette and more localized compression folds.

2. The low-contrast planar shading in 3612d7e obscured the drape. Replaced
   uniform ripples with asymmetric waist and underarm ridges on a normalized
   ellipse. Added a denser contoured test torso with both arms. Five tests and
   build passed. Two Chromium views now show diagonal gathering near the waist
   and an open shoulder gap on the fixture. Peak travel was 27.58 mm.
   Median update time for 1,900 particles was 2.7 ms during a parallel build.
   Next, reduce the cost of the dense mesh and measure separately.

3. On an isolated rerun 06f7653 took 1.7 ms median and 4.1 ms p95 to
   update one dense test rig. Cached edge mass factors, skipped pinned
   particles and replaced per-frame geometry normal reconstruction with
   direct accumulation on the welded topology. Same 480-frame Chromium
   run measured 0.9 ms median and 2.5 ms p95 with 27.58 mm peak travel.
   Front and rear views retained the folds and shoulder gap. Normals
   agreed with Three above 0.99999 dot away from UV seams. Six tests and
   build passed. Next, drive the character team's skinned mesh directly.

4. The character team's jersey contains the sleeves and uses skinning, so
   root-only motion on 74d9545 missed stroke forces. Added named skinned
   jersey/shorts discovery and weight-blended acceleration from bone transforms.
   The vertex buffers stay in bind space and the GPU applies the original skin.
   Build and seven tests passed. In a separate checkout with characters
   0d5c320, Chromium rendered the posed 23,792-triangle athlete front and rear
   with 11.75 mm peak sleeve travel, 0.6 ms median CPU and 1.1 ms p95 for one
   player over 300 measured frames. The rear hem visibly intersects the
   waistband. Next, fit the outer layer to clear overlapping apparel.

5. The shorts pierced the back trim on 8bb5e57. Fitted the jersey against
   tangent planes derived from the matching skinned waistband. Eight tests
   and build passed. The overlapping cylinder stress test maintained a gap
   above 2.9 mm over 120 lateral frames. Rear trim appeared continuous in
   Chromium with characters 426303d. In an isolated combined run with
   animation 931d7eb and characters 426303d, the two athletes rendered
   through their frame hooks at 47,584 triangles. Front contact and rear
   follow-through views showed no visible rear trim tear. Jersey travel
   reached the 33 mm cap. The pair cost 2.0 ms median and 4.6 ms p95 CPU
   in this software-rendered run. Next, improve response near the tether limit
   and budget for lower-powered devices.

## Integration details

Skinned jersey and shorts named like the character module are also detected
without tags. The waistband proxy requires a common parent, skeleton and
bind matrix, with the hip centre on the local Y axis. This is a bind-space
approximation. It cannot guarantee clearance during arbitrary blends or
leg crossings. Dispose cloth before the character resources. Simulation
uses a 120 Hz timestep for close and medium garments, 60 Hz for distant
garments. Work is capped at 1/15 s per render. Only close-ups on screens
at least 768 CSS pixels wide use two projection passes. The CPU figures above are fixture
observations, not portable frame budgets. No external assets were used.

6. At 240 Hz, a velocity change on the first display frame of a cloth step
   was discarded on a4d3e2b. Moving the pulse by one display frame changed
   a hem vertex by 1.386 mm. Integrated accelerations by the time they
   occupy in each step. The residual was below 0.5 µm. Build and nine tests
   passed. A local assembly with architecture f2385f6, characters 1d1e3e7
   and animation 931d7eb passed the release build with Emscripten 4.0.10
   and the entry check at desktop tick 176 and portrait tick 448. Both
   WebGL2 views showed uninterrupted rear trim. The back panel still reads
   mostly flat from the court camera. Next, improve dynamic crease definition.
   This assembly used the architecture calibration fixture for engine state.

7. On 4b53ee9 a held lean relaxed back to the neutral crease pattern. Added
   compression and twist from chest orientation relative to the hips.
   Deformation is constrained in bind space before refreshing face normals.
   In the 0.45 radian bend test the front developed 3–7 mm folds while the
   back changed less than 0.01 mm. Changing heading after settling altered
   coordinates by less than 1 µm. Build and ten tests passed. Chromium with
   characters 2dd204b and animation c2619b3 showed subtle oblique gathering
   at contact, a still-smooth rear panel and continuous trim. For the pair,
   1.7 ms median and 4.6 ms p95 CPU. Next, reduce the work for distant kits.

8. The pair cost up to 4.6 ms p95 on e66f558. Added camera-distance tiers
   by projected garment span, hysteresis and velocity conversion on timestep
   changes. Under the fixed court lens the instrumented pair measured 1.4 ms
   median and 3.9 ms p95 in Chromium. The stress case at 144 Hz kept frame
   jumps under 5 mm while switching tiers. Build and eleven tests passed.
   A separate composite of studio runtime sources including architecture
   cd4afab, engine cb1ad35, animation a5204f8 and characters 5da6e9e built
   the full WebAssembly engine. The app entry showed both athletes in
   intact kits at 960 × 540 (tick 176) and 390 × 844 (tick 448). This
   does not measure physical mobile performance. Next, address retarget
   latency and rapid sequences with forward lean and lateral recovery.

9. On eecfbfc the character adapter sampled its final pose only during
   traversal, leaving garment forces a frame behind. Updated each athlete
   root before reading the joints, and reset on tick rewind. A 4 mm root
   impulse now moves the hem in the same frame. Pause and restart checks
   preserve and clear displacement respectively. For a timing stress case,
   a studio-reviewed 25 fps excerpt showed four apparent alternate strokes
   about 0.4–0.7 s apart. The frame spacing is 40 ms and some contacts were
   obscured. Used approximate windows with synthetic lean, turn and lateral
   inputs. At 25, 60 and 144 Hz the hem moved over 8 mm, stayed within
   33.01 mm and recovered to within 1 mm after the sequence. Fifteen tests
   and build passed. With characters 5da6e9e and animation a5204f8, front
   and rear Chromium views showed continuous shoulder trim at the third
   stroke and its follow-through. Next, guard against the residual 33 mm
   travel saturation under strong direction changes.

10. In a 183-frame paired browser exercise on ef8c7f0, 439 jersey
    vertex samples reached 32.95 mm and one vertex moved 26.68 mm in
    a frame. Replaced the abrupt tether with a smooth transition above
    72% travel and limited relative particle speed. Same exercise now had
    zero samples at 32.95 mm, 28.11 mm peak displacement and 13.92 mm
    peak frame difference including pose creases. Front and rear views
    retained a continuous hem. The full and distant stress cases both kept
    unskinned motion below 13.01 mm per 60 Hz frame. Seventeen tests and
    build passed. Next, make the multi-angle checks reproducible without
    requiring the full game build.

11. The isolated rendering checks on 90dab2b required an external harness
    and exposed the top of the diagnostic sleeves. Added a repeatable
    inspection route and closed the shoulder cap. Build and 17 tests
    passed, including pole normals. At 520 × 580 in Chromium the standalone
    diagnostic rig reached 22.88 mm peak and had no shoulder opening at
    frame 98. With characters b70cae8 and animation f85db34, front, side
    and rear views reached 27.72 mm. A narrow skin-coloured line was visible
    on the front of a shorts leg. Next, investigate thigh separation.

### Inspect in Vite

Start `npm run dev`. Open `/tests/cloth/?angle=30&frame=98` for the
third exchange and `/tests/cloth/?angle=164&frame=105` for follow-through.
Omit `frame` to play, set `rate` to change the sampling frequency, or add
`&fixture` for the small independent rig. The Vite fixture loads the studio
characters and animation when available. The measurement at the bottom
reports maximum jersey vertex movement in bind space since frame zero.
It excludes the rigid pose applied by skinning.

12. A 160-frame stress sweep of the right thigh on 67f8731 found 125
    shorts samples inside an elliptical proxy of the skin between heights
    0.682 and 0.800 m. Recovered weighted thigh cross sections at bind time
    and constrained the shorts to outward tangent planes. The same sweep
    found zero negative samples and a minimum 4.22 mm proxy gap. A separate
    deliberately tight leg fixture stayed above 2.9 mm. Build and eighteen
    tests passed. At 520 × 580 the three athlete views retained the garment
    silhouette. A fine vertical line in the 30° view remained. A ray at
    pixel (221,480) hit shorts about 21 mm before skin, so that line cannot
    be attributed to thigh penetration from this evidence. Next, compare
    rasterization settings and inspect cuff clearance with the latest skin.

The thigh approximation reads the character module's `skin` mesh and
`leftUpperLeg` / `rightUpperLeg` weight groups. It assumes horizontal
rings in bind space. Incompatible templates retain fit-normal limits.

13. In a controlled 160-frame upper arm swing on 7155963, 48 samples
    from the outside of the right sleeve fell inside the skinned biceps
    approximation, with a minimum gap of −0.77 mm. Extended the fitted
    tangent planes along the arm slope, with a distinct allowance for
    the turned-in cuff. The first pass lost contact at the lowest ring
    of the slanted cylinder test. Continuing the local slope at that
    boundary fixed the regression. The character sweep now showed zero
    exterior intrusions and a 2.59 mm minimum proxy gap. Nineteen tests
    and build passed. Chromium with characters f4901b0 and animation
    04511f6 showed continuous cuff trim at 30°, 67° and 164°. The earlier
    shorts line appeared only with multisampling enabled in the isolated
    software renderer at the tested angle. No app renderer changes.
    Next, audit the folded cuff and seam vertices on compact-detail kits.

14. Four stationary garments marked their position buffers dirty 240
    times in the first 60 updates. Start at equilibrium, preserve tick
    phase during sleep and rebuild the fit only when the held pose
    changes. The same Chromium two-player check now records zero such
    revisions and about 2.84 mm peak jersey motion on the first 4 mm
    lateral input. The 30° view stayed fitted at frame 0, moved at
    frame 4 and the 164° view kept the rear hem attached at frame 105.
    Twenty department tests and build passed. The preceding c8d7fb2
    composite also passed 27 tests, WASM release and desktop/portrait
    entry checks. Next, repeat fit checks with the latest character rig.

15. A new face orientation audit on characters b2f6355 found 32
    jersey and 24 shorts triangles facing more than 90° away from
    their source normals at rest. Local wrinkle depth now fades to
    zero on the smallest trim edges. Both counts fell to zero. A
    160-frame stress run still found 2,929 jersey and 3,895 shorts
    face-frame reversals at full detail. The arm sweep maintained
    4.29 mm proxy clearance. Front and rear Chromium views on
    animation 98148d9 showed thinner, even piping at the arm openings.
    The build and 21 tests passed. Next, constrain differential
    motion across narrow sewn bands during strokes.

16. The narrow piping changed direction independently of its neighbours
    during rapid reversals. Grouped short runs of 2–8 vertices, preserving
    their fitted cross-section while satisfying the tightest contact and
    travel limits. Across the same 160-frame run the jersey had no flips
    relative to either source or fit. Shorts had two relative to source
    and 179 relative to fit, mostly at the turned-in return. Front and
    back views retained continuous trim. The upper-arm sweep maintained
    4.21 mm minimum exterior clearance. Twenty-three tests and build
    passed. Next, resolve the inner return without thickening the hem.

17. Detected open hems from the welded triangle boundary and coupled
    each inward return to its nearest directly connected band within
    23 mm. The same 160-frame stress run now has zero face reversals
    relative to source and fit, with no faces shrinking below 10% of
    their initial area, for both garments at match/full, match/distant
    and compact/reduced. These are bind-space measurements before GPU
    skinning. The front and rear Chromium views retain continuous trim
    with 10.63 mm peak sleeve displacement. Exterior clearance stayed
    above 4.0 mm in the isolated arm run. Build and 23 tests passed.
    Next, make the orientation audit reproducible with moving peers.

18. Added an optional CPU-skinned face audit to the actual Vite
    inspection page. With characters and animation available, open
    `/tests/cloth/?audit&angle=164&frame=180` at 960 × 540 and read
    `canvas.dataset.audit`. Both reference and moved geometry receive
    the same bone transforms. A reversed face has a negative normal
    dot product. A collapsed face falls below 10% of the original
    posed area. This diagnostic adds CPU work only to the test page.
    On b2f6355 and 98148d9 the inspection found 28 jersey reversals
    in 460,464 triangle samples and one shorts reversal in 234,576.
    The 30° and 164° views showed continuous piping but did not resolve
    all subpixel folds. Twenty-four tests and build passed. Next,
    constrain the two affected triangles on the jersey bottom edge
    and check the blended thigh-to-hip transition.

19. Both jersey faces in the posed audit shared the curved bottom hem.
    Increased the trim run threshold from 5 to 8 mm only for edges
    that join an open boundary to an interior row. In the same 181
    frames all 28 jersey reversals and the single area collapse were
    eliminated. Minimum posed jersey area rose from 8.59% to 20.51%
    of the unmodified mesh. The 30° front and 164° rear views retained
    a free-moving lower edge, with 26.81 mm peak jersey displacement.
    The three bind-space stress configurations still had zero reversals.
    Build and 25 tests passed. One posed shorts reversal remains.

20. Tapered extra relief and travel over the blended hip attachment.
    The unblended lower leg still swings independently. Rigid single
    hip bindings retain free lower edges. The posed 181-frame check
    now shows zero reversals and no collapses across 695,040 triangle
    samples, minimum area ratios 0.205 jersey and 0.127 shorts. The
    same front and back views showed clean upper leg panels through
    the crouch. All 27 tests and build passed. The eecdf19 local
    composite with updated peers b2f6355 and 98148d9 passed 31 tests
    and release. The entry check exceeded 12 seconds twice. With a
    90-second diagnostic limit both screen sizes rendered and pause
    and restart passed at ticks 608 and 135. No repository timeout
    was changed. Next, repeat mobile posed checks at several rates.

## Physical knit spacing

21. The local composite on cloth 491050e and architecture 1d85306
    passed release and the unmodified desktop/portrait entry check.
    Startup took 12,443 ms and 3,653 ms with software rendering.
    On characters 72cdf5e and materials b5eae94, front and rear
    close-ups revealed enlarged yarn loops at the waist. The mean
    course pitch across each torso row interval varied from 0.109 to
    5.601 mm. Fitting V coordinates to mean physical panel distance
    set those interval averages to 2.000 mm in both mesh densities.
    This pitch is authored. No thread size can be inferred from the
    studio sample. At 17° and 164° the waist now has finer detail.
    Twenty-nine tests and build passed. Sleeve columns still averaged
    only 1.398 mm compared with 2.625 mm on the torso. Next, align
    horizontal pitch without introducing a phase jump at the seam.

22. Selected an integer number of horizontal texture repeats using
    median panel circumference. On match-detail rows 4 through 10,
    the sleeve/torso mean column width difference fell from 1.227
    to 0.296 mm. Compact detail had a 0.179 mm difference. The
    17°/164° views showed more distinct sleeve loops and continuous
    piping. Build and 30 tests passed. Elliptic torso columns still
    ranged from 1.936 to 3.137 mm. Next, account for arc length
    without shearing the cloth across thin rows.

23. Weighted horizontal coordinates by arc length aggregated across
    each column. This keeps courses aligned down the entire seam.
    Match-detail torso column widths on rows 4–10 now range from
    2.165 to 2.778 mm, with a coefficient of variation of 5.0%
    versus 12.1%. The sleeve improved from 8.9% to 8.3%. Both
    close-up views retained the same trim and fold shapes. No
    posed face reversals in either run. Build and 31 tests passed.
    Next, distinguish open panels and intentional nonuniform UVs
    from the studio's regular closed lofts.

24. The first mapping pass recognized some open and custom panels.
    Required coincident seam vertices, uniformly authored source
    coordinates, and a matching fan before adjusting cap wedges.
    Added regression cases for open panels, custom U and custom V.
    The 17° and 164° Chromium views retained knit detail and showed
    no posed face reversals. All 34 tests and build passed. Next,
    reproduce the textured inspection with an optional materials
    module through the checked-in test page.

25. Added optional live studio materials and a tight camera to the
    Vite inspection page. With characters, animation and materials
    installed, open `/tests/cloth/?knit&audit&angle=17&frame=98`.
    For a sleeve profile use angle 76 at frame 30, and for the back
    use angle 164 at frame 105. The page reports the bound texture
    in `canvas.dataset.knit`. At 960 × 540 all three views reported
    `textile/albedo`, with continuous cuff trim, 26.81 mm peak jersey
    motion and no reversals or collapses. The standalone checkout
    reported an untextured test garment. Build and 34 tests passed.
    Next, check oblique court views during dynamic resolution changes.

## Binding cost

26. A Chromium counter around the skin's index and weight attribute
    reads found 114,880 reads at match-detail startup (81,696 compact).
    Grouped left and right limb sections in one pass per garment and
    stopped after the dominant influence. Startup counts fell to
    30,784 and 21,992 respectively, with no further reads in 120
    movement frames. A second-influence regression test exercises
    the lookup. All 35 tests and the build passed. The three
    textured Chromium views were byte-identical to 858eba1. Next,
    share the section scan across garments during a single discovery.

27. The jersey and shorts still repeated the full skin scan. Shared
    cross sections by skin identity and scale for one discovery only.
    Attribute reads fell again to 15,392 match and 10,996 compact.
    The late-mount test verified a fresh scan on the next discovery.
    Build and 35 tests passed, with exact image matches at 17°, 76°
    and 164°. Next, measure allocation cost in the topology builder.

28. Removed per-vertex string and array allocation from seam welding.
    A numeric bucket selects candidates, with exact micrometre-bin
    comparisons before sharing a particle. A regression fixture puts
    two different points in the same bucket. In 36 alternating warm
    two-player Chromium binds per variant the match median fell from
    24.8 to 22.1 ms and compact from 14.1 to 13.0 ms. These figures
    include discovery and one zero-time update. Build and 36 tests
    passed, with three unchanged textured views. Next, remove
    repeated edge measurements during fitting.

29. Reused the cut dimensions from relief fitting when grouping trim,
    removing a full repeat measurement pass. Singleton vertices no
    longer allocate a group array. In a fresh alternating test the
    match median moved from 25.4 to 22.5 ms and compact from 16.1
    to 14.2 ms. Match p95 worsened from 46.0 to 51.2 ms in this
    small sample, so no tail-latency improvement is claimed. Build,
    36 tests and all three textured image comparisons passed.
    Next, reduce adjacency allocation and retest against the
    published baseline in alternating order.

30. Built indexed adjacency directly into typed buffers and tracked
    open edges with one offset map. Three byte-identical visual checks,
    36 tests and build passed. Against 858eba1 in 120 alternating
    two-player warm binds per variant, match median fell from 22.8 to
    19.7 ms and compact from 17.2 to 14.5 ms. Match p95 rose from
    44.1 to 52.2 ms and compact p95 from 30.8 to 33.0 ms. Next,
    investigate the extra temporary arrays before submission.

31. Removed the oversized temporary adjacency array and its final
    copy. Signed first-occurrence offsets now determine the exact
    allocation, while retaining traversal order. In 120 alternating
    warm samples against 858eba1, match median went from 25.6 to
    20.6 ms and compact from 21.0 to 19.4 ms. P95 remained 1 ms
    higher in both configurations. The build, 36 tests and the three
    image comparisons passed. Next, measure a complete two-athlete
    bind on the integrated branch and inspect the collar during play.

### Sleeve response

32. Inspected the synchronized rig in Chromium. The public build rendered
    the match at 960×540 and 390×844 and passed pause/reset. A separate
    local build used native engine d27f091 and 0b0176b character, animation,
    material and broadcast code. On the latter a held 0.6 rad lean with
    0.3 rad twist added up to 2.98 mm to the sleeves, while raising the arm
    alone drove no settled crease. Excluded upper-arm-weighted particles
    from trunk folds. Both sleeves now stay within 0.01 mm in the lean and
    torso peak remains 7.36 mm. Close front, side and rear replay views
    showed smooth sleeves and intact piping. Across 190 frames from the
    first paddle replay, none of 483,360 jersey face comparisons reversed
    or collapsed. All 9,120 outer neckline samples cleared the neck by
    8.82–24.09 mm along rays from the neck centre. This excludes the
    inward return. Next, shape creases on the compressed side of each arm.

33. Added a shoulder-relative compression field using the upper-arm
    transform in chest coordinates. The settled 1 rad forward lift now
    forms a 4.71 mm peak on the active sleeve and the lateral 0.82 rad
    raise reaches 4.12 mm. Neither leaked to the opposite sleeve.
    Build and 38 tests passed. Front, side and rear WebGL replay views
    showed subtle folds and unchanged collar clearance, but 10 of 483,360
    triangle comparisons reversed. This intermediate version fails the
    orientation gate. Next, identify the affected blend and constrain it.

34. The two reversed faces shared the heavily blended shoulder rows
    of the free arm. Tapered secondary folds by arm weight and supplied
    a chest reference when a sleeve is entirely arm-weighted. Zero
    reversals or collapses in 483,360 posed face comparisons, minimum
    area ratio 0.355. The front, rear and oblique browser views kept
    the cuff and shoulder seam continuous. Forward-lift peak remained
    4.71 mm. Build and 39 tests passed. A pure 0.7 rad upper-arm roll
    still showed no settled diagonal gathering. Next, respond to torsion.

35. Added signed axial twist and opposing diagonal folds with the
    existing contact and travel projection. A 0.7 rad roll now drives a
    3.31 mm peak on the right sleeve, with no measurable opposite-side
    or torso response. Reverse roll passed a symmetry test. Build and 40
    tests passed. Replay shoulder views showed a subtle diagonal highlight
    below the cap and stable cuff colour. No face reversals or collapses.
    In 200 frames per detail with independent rotating arms, minimum
    vertex clearance to interpolated upper-arm ellipses was 0.78 mm
    and minimum centroid clearance was 1.19 mm across both sleeves.
    Next, test between the cuff vertices on the coarser mesh.

36. Vertex tests missed 3,189 negative edge-midpoint samples on the
    compact inward cuff lip. Worst inferred clearance was −0.574 mm.
    Added a rim allowance from the fitted chord length and arm curvature
    without increasing allowable inward travel. The same 200-frame sweep
    had no negative midpoint samples in 268,800 compact and 403,200 match
    checks. Minima rose to 0.414 mm compact and 0.576 mm match. These
    compare against analytic arm sections, not a general guarantee of
    skin contact elsewhere. Build and 42 tests passed. Three close
    replay views plus portrait 25, 60 and 120 Hz checks showed intact
    turned cuffs and no reversed or collapsed faces. Next, profile
    per-frame work on both athletes and inspect the off-side sleeve.

37. Separate meshes tagged sleeve had inertial response but lacked
    pose-dependent creases. Enabled the shoulder field for those panels.
    In the local composite, split the actual left sleeve onto the same
    skeleton and replayed 190 frames. Three close WebGL views showed a
    continuous folded cuff, compressed front and smooth upper cap. None
    of 123,120 split-sleeve faces reversed or collapsed. The standard
    jersey had no failures over 483,360 face checks. Build and 43 tests
    passed. For the standard kit in cycle 36, 480 timed two-athlete
    updates per variant against 67917f4 took 2.0 vs 2.3 ms median match
    and 1.3 vs 1.2 ms compact, with p95 5.2 vs 5.6 and 3.7 vs 3.7 ms
    respectively. This is browser CPU time without rendering. Next,
    inspect the V-neck profile from front and oblique angles.

### Neckline

38. The front piping turned 38.19° in one match-detail step and 50.67°
    at compact detail. Fitted the closed, fully chest-weighted studio loft
    on the private clone. A shared vertical press across the seven rows
    reduced those to 28.62° and 42.15° while preserving every inter-row
    width within 0.2 micrometres. Build, typecheck and 45 tests passed.
    Three WebGL replay views showed the shallower front bend, with a
    flattened notch and angular side profile still visible. All 9,120
    outer-band ray samples cleared the neck by at least 8.73 mm and no
    posed face reversed or collapsed. Next, distribute the remaining
    bend across the coarse front arc.

39. The front remained flat across a single coarse span. Replaced the
    local three-point press with a continuous easing of the front drop,
    fading to zero at the sides. Row 22 front turns fell to 25.63°
    match and 35.40° compact. Build and 45 tests passed. Front and
    oblique replay views exposed a smoother V, with short straight
    spans still visible on the compact piping. Both replay meshes passed
    805,600 total face checks and 15,200 trim ray samples, minimum radial
    gap 8.65 mm. Next, measure the high-frequency radial ripples that
    remain when the knitted panel meets the bound edge.

40. Tight binding inherited the jersey's free-panel radial wrinkles.
    Fitted the first harmonic ellipse and reduced the higher-frequency
    residue to 15% at the trim. Front turns reached 24.19° match and
    34.22° compact, preserving inter-row widths and both UV splits.
    The side outline looked less scalloped in front and oblique WebGL
    views. Build, 45 tests and the added residual checks passed. Both
    replays passed with minimum outer-band clearance 8.64 mm. Next,
    challenge recognition with asymmetric cuts and custom UVs before
    relying on this fit with additional costumes.

41. Four negative tests failed when the fitter saw an asymmetric
    profile, painted kit, custom UVs and morph targets. The fitter
    now checks all rows before writing and declines these cuts.
    Build and 49 tests passed. Three byte-identical rendered replay
    comparisons preserved the previous result. The first adjacent
    chest span changed length by up to 13.31% match and 18.85% compact,
    exceeding the 6% target. Next, spread that strain through the yoke.

42. Spread the press over the adjoining chest-weighted yoke, giving
    less freedom to the stripe. Maximum length change across the three
    adjacent rows fell from 13.31% to 5.01% match and from 18.85% to
    3.69% compact. A new regression check enforces 6%. Three replay
    views showed a gentler transition to the front panel. Build and 49
    tests passed. Across match and compact replay, no failed face or
    outer trim ray checks. Next, make collar and edge-midpoint checks
    reproducible directly from the browser fixture.

43. Added a reproducible skinned neck audit tracking both exposed
    binding rows and their edge midpoints. The browser fixture accepts
    `/tests/cloth/?knit&collar&audit&frame=98&angle=17`. Inspect the
    canvas data-neck and data-audit attributes. The other views used
    105/164° and 30/76°. Across these runs, 22,656 vertex and midpoint
    samples had no misses or penetration. Minimum radial gap was
    8.66 mm. Two tests change the skin detail under a bound jersey.
    Build and 51 tests passed. Front, rear and side WebGL views show
    intact piping and some angularity up close. A dark stipple on
    the raised sleeve disappears without the textile finish. Next,
    isolate its relationship to UV gradients and the material.

### Posed normals

44. The cuff and cap were intact in close replay but a dark speckle
    appeared at the raised shoulder. The 164° view at frame 105 had
    65 pixels below blue channel 70 within x 800–836 and y 349–385 of
    a 960×540 canvas. Removing the bump map for diagnosis eliminated
    them. Keeping the bump map and comparing 115 non-seam normals to
    posed face averages exposed a 51.33° p95 angular error. Corrected
    normals by inverting the pending skin transform. The same region
    now has zero such pixels, with p95 below 0.001°. The three angles
    were checked again with the integrated a079f7d rig. Build and 53
    tests passed. During concurrent builds the initial compact median
    rose from 1.5 to 4.5 ms over 480 updates on two athletes. Next,
    restrict correction to the region with changing weights.

45. Restricted the correction to particles touching triangles with
    differing skin transforms, keeping the surrounding faces in the
    normal sum. Three fixed camera comparisons changed just two pixels
    by one channel level. No dark speckles returned. The browser measured
    290 matrix inversions per match jersey and 194 compact. In the loaded
    480-frame paired trial, median CPU cost relative to the preceding
    uncorrected kit was +2.2 ms match and +1.6 ms compact. Build and 53
    tests passed. Next, reuse identical skin blends around each ring.

46. Shared the same weighted transforms across repeated loft points.
    Instrumenting Three matrix inversion during a posed reset showed
    12 inversions per jersey at each detail, down from 290/194. All
    three browser images were pixel-identical to the previous cycle.
    The rear close view retained a clean shoulder highlight. Build and
    53 tests passed. Next, remove per-face map lookups and per-vertex
    iterator entries from the frame loop.

47. Each active triangle performed three map lookups per update and
    the correction loop iterated temporary key/value pairs. Resolved
    corner references at bind time and stored the correction records
    in traversal order. All three camera comparisons were pixel-identical.
    The close rear view still showed the expected knitted highlight.
    Build and 53 tests passed. Next, check poses published between solver
    steps on a high refresh display.

48. Between solver steps a 0.06 rad arm turn at 240 Hz left the
    mesh normals up to 0.179 rad off on match and 0.155 on compact.
    Reproject normals on intervening arm motion without advancing or
    uploading positions. Both tests now stay below 0.001 rad. Build
    and 55 tests passed. Front, side and rear 240 Hz pose samples
    show continuous knit on the sleeve. The 60 Hz comparisons were
    pixel-identical to cycle 47. A separate WebAssembly serve probe
    drove the app loop, animation, two athletes and four garments for
    211 frames. It logged three paddle events and zero reversed or
    collapsed faces in 1,620,480 triangle samples. Median cloth time
    was 3.4 ms with p95 7.4 ms after 20 warmup frames in Chromium.
    The probe renders selected views without the arena, so these are
    CPU measurements only. The sleeve cap still has a pronounced join.
    Next, check recovery when the renderer misses the 30 Hz budget.

### Full-load timing

49. The app advances up to 16 ticks at 240 Hz. Cloth integrated only
    half that time and discarded partial samples near its old cap.
    Preserve the phase and cover all 16 ticks with at most eight close
    or four distant steps. Two compact-jersey plant tests started at
    2.03 and 2.89 mm RMS error against a 120 Hz reference. Both now
    fall below 1.6 mm. In Chromium the match jersey at 15 Hz fell
    from 2.032 to 0.792 mm full and 2.611 to 0.966 mm distant across
    18 samples. The three 15 Hz engine views showed intact hems and
    piping, with a strong shoulder join. All 276,480 garment face
    comparisons passed. Build and 57 tests passed. During concurrent
    software rendering median two-athlete CPU time was 12.7 ms over
    34 updates after warmup. Next, eliminate redundant solver work.

50. Two pinned endpoints made 1,200 of 3,864 match jersey projections
    and 720 of 2,016 shorts projections redundant. Compact the graph
    after trim discovery, retaining the full set for contact fitting
    and preserving projection order. In 360 paired runs of eight
    two-pass steps on one jersey the median fell from 2.6 to 2.3 ms
    match and 1.3 to 1.2 ms compact. The two solvers agreed exactly
    on the sampled positions. All three browser views were identical
    to cycle 49, including the raised shoulder. Build and 57 tests
    passed. Next, check the cost of converting floating edge offsets.

51. The projection loop retained storage for the entire cut and
    represented particle offsets as floats. A trial integer view
    had mixed CPU results. Instead, store only active endpoints and
    their three float properties after fitting. Projection buffers
    for one jersey and shorts now use 63,360 vs 117,600 bytes match
    and 42,240 vs 78,400 compact. The full cut is still allocated
    temporarily during fitting. The wide-cut test verifies indices
    above 65,535, ordering and gains. Across 360 paired runs the
    median was unchanged at 1.9 ms match and fell 2.0 to 1.8 ms
    compact. Positions agreed exactly. The three WebGL comparisons
    were pixel-identical with intact sleeve trim. Build and 58 tests
    passed. Next, reduce the per-step visits to pinned particles.

52. A free-particle index list improved the compact median but
    regressed the match median during a loaded run. Removed the list.
    Instead skip pinned acceleration calculations at bind while still
    tracking every joint for relative arm and chest motion. The two
    garments per athlete now need 1,799 instead of 2,812 weighted
    contributions on match and 1,199 instead of 1,876 compact. All
    three 15 Hz views remained pixel-identical and no faces flipped
    or collapsed. Build and 58 tests passed. In a separate instrumented
    arena run before this optimization, 35 of 73 frames hit the app
    ceiling. The serve, rally and point phases ran in WebGL. Cloth CPU
    median 8.9 ms and p95 24.8 ms after ten warmup frames under
    concurrent software rendering. Post-point close-up showed a strong
    sleeve join. Next, make mixed intervals reproducible in the fixture.

53. The public fixture could only run uniform rates at or above
    20 Hz. Added a 15 Hz setting, a repeating sequence of seven
    intervals spanning 40 engine ticks and a canvas tick readout.
    The four-second timing test passed without lost ticks. Build
    and 59 tests passed. Inspected desktop frames 22 and 69 with
    mixed timing, 32 at 15 Hz and portrait 134 with mixed timing.
    Peak jersey travel stayed below 28 mm in these views. No
    reversals or collapses across 829,440 posed triangle samples.
    The front view reveals a navy patch near the hem despite the
    healthy face counts. Next, identify the surface at this patch
    and audit posed contact independently of face orientation.

Use `/tests/cloth/?knit&audit&mixed&frame=22&angle=17` for the front
view. Substitute `rate=15` for `mixed` to use the slowest uniform
app interval. Read `data-tick` and `data-audit` on the canvas.

### Waistband contact under the mixed load

54. Three camera rays at mixed frame 22 found the shorts 3.28–3.64
    mm in front of the jersey at 820×480. Radial sampling through
    the upper two belt rows found 67 intrusions down to −12.05 mm.
    Follow the hips where the jersey overlaps the pinned waist and
    ease back to the spinal blend above. The change affects the
    runtime geometry clone only. All three camera rays now meet
    jersey first. The navy patch vanished in the front view. Across
    the four browser checks, zero negative gaps in 20,201 matched
    samples. 535 further rays missed the shirt, requiring a separate
    top-edge audit. Build and 59 tests passed. Next, verify custom
    geometry and reject incompatible authored weights before writing.

55. Three of four tests for alternate garment data failed. Validate
    the waist loft, UVs, skin channels, material, morph attributes
    and rigid belt before editing runtime weights. All four now retain
    their original weights. The camera-ray check still finds the
    jersey first and all four browser renders are byte-identical to
    cycle 54. Build and 63 tests passed. Next, split the top-edge
    and lower ring samples and retain the check as a regression test.

56. A single missed-ray count could not distinguish an exposed
    lower ring from a gap at the top of the waistband. Added the
    two counters to `data-belt` via `?knit&audit&mixed&belt&frame=22`.
    The four browser views were byte-identical to cycle 55. The top
    edge had zero misses in 10,368 samples, with a minimum 9.08 mm
    gap. All 535 misses were on the lower ring. Two lean, twist and
    plant tests also verify the source weights stay unchanged through
    a live binding. Build and 65 tests passed. Next, smooth the strong
    contraction at the transition to spinal motion in the side view.

57. The first hip transition contracted one row to 23.7% of its
    original spacing in a planted lean. A wider linear blend starting
    too low reintroduced up to 3.81 mm intrusion in a stress test.
    Start 2 mm above the waistband, limit spinal influence over
    188 mm and use the mean row height. In the 40-pose match check,
    the minimum spacing is now 58.6% across rows two through eight.
    Both detail tests also include the row above and bound all
    longitudinal changes below 45%. Build and 67 tests passed.
    Browser side view shows a softer transition, front shows no
    patch, and the smallest top-edge gap in the four camera runs
    was 6.09 mm. Next, check the interior of the belt strip.

58. Sampling only the top and lower rings could miss the middle of
    the strip. Added interior probes through the actual vertical and
    diagonal edge midpoints of the posed triangles. All 10,368 new
    browser samples hit the jersey, with a minimum 7.65 mm gap.
    Combined top, interior and lower checks in the four views found
    30,572 matches and zero negative gaps. All 532 misses were on the
    lower ring. The four images were byte-identical to cycle 57 and
    the exposed front patch stayed covered. Build and 67 tests passed.
    Next, repeat on the integrated athlete and low-return motion.

The fixture accepts `?knit&audit&belt&mixed&frame=22&angle=17`.
Use frame 69 at 164°, frame 32 at 76° with `rate=15` replacing
`mixed`, and portrait frame 134 at −36° to reproduce the remaining
views. Desktop was 820×480 and portrait was 390×640. The three
belt counters measure radial gaps at the named samples. They
cannot certify collision freedom between samples, and the moving
hem can rise above the lower ring. No extra draw calls or materials
are required by the waist fit. The probe runs on the test page only.

### Compatibility with the deltoid and connected head

59. The new support joints in the integrated rig put part of the
    sleeve cap outside the upper-arm weight group. Four tests failed,
    the worst by 0.432 radians. Include the deltoid in the normal
    correction and keep secondary creases on the free sleeve. Both
    detail tiers now pass the posed and intervening-frame thresholds
    of 0.001 rad. 51 of 55 cloth tests passed. The browser showed the
    sleeve trim, but the collar camera pointed at the torso or arm.
    Four remaining failures in the collar tests. Next, locate the
    neck within the new connected head.

60. The connected face now follows other body parts. The old probe
    mistook a limb for the neck and missed 504 and 336 samples during
    detail changes. Locate the base ring and extract the indexed
    neck strips for each skin geometry. The camera again frames the
    collar in all three WebGL views, with zero failures in 22,656
    probes and minimum gap 6.75 mm. 53 of 55 tests passed. Next,
    account for the raised inner fold on the two new collar rows.

61. Rows 23 and 24 now rise by 1.5 mm along the V. Recognize the
    two authored fold profiles, then validate every column against
    its profile with the same 0.1 mm tolerance. All 55 cloth tests
    passed. The earlier front corner at frame 98 is rounder, the
    side and rear piping remain visible, and the smallest gap across
    the three camera runs is 6.74 mm. Next, verify that changing the
    storage order of helper weights cannot change sleeve motion.

62. Swapping the helper and arm channels without changing their
    weights moved folds 3.019 mm match and 2.922 mm compact. Give
    the arm contribution precedence independent of channel order.
    Both tests now agree within 0.1 µm. All 57 cloth checks passed.
    Camera images remained byte-identical to cycle 61, including
    the shoulder under rotation. Next, verify that profile recognition
    rejects a displaced whole row and a malformed individual stitch.

63. A single stitch displaced by 0.11 mm failed the profile check
    as intended. Moving the whole ring the same distance went
    unnoticed. Verify the rear stack heights before pressing, retaining
    the same tolerance. Both custom cuts now pass through unchanged.
    All 59 tests passed. Front, side and rear renders were byte-identical
    to cycle 62, with no missed rays or penetration. The registered
    rig and animation on bde767a match 956c56e. Next, verify the
    synchronized department head against the entire production build.

### Integrated serve and recovery inspection

64. The synthetic drill could miss the native low backhand. Added
    an optional WASM path to the inspection page. Build the game
    first, then use `/tests/cloth/?native&knit&belt&audit&rate=60&frame=121&angle=164`
    in Vite. The game loop accepts input only. Paddle events occurred
    at ticks 139, 342 and 483. Compared with d7888f8 across three
    browser runs (15 and 60 Hz desktop, 15 Hz portrait), 190 inside
    top samples became zero of 28,736. Worst top gap improved from
    −4.25 to +9.81 mm. Of the 28,736 lower samples, 2,308 were
    uncovered and excluded from gap statistics. Neither variant
    reversed a face in 2,298,880 comparisons. The four direct page
    views show an intact neck and sleeves but the landscape view
    cuts off the waistband. All 71 tests and the build passed.
    Next, center the inspection camera on the actual moving belt.

65. Follow the midpoint between the two posed belt rings when
    inspecting the waistband. Frame 9 now shows the whole overlap.
    The back and profile reveal a sharp join between the seat and leg
    panels below the tested band. The hand partly masks the belt in
    portrait. Four browser measurements matched cycle 64 exactly,
    all 71 tests and build passed. Frame 9 at 15 Hz reached tick 141,
    three short of elapsed time. Next, distinguish dropped ticks from
    actual garment lag in the browser.

66. Report the game loop's cumulative dropped ticks, phase and
    contact history. Reject unframed native inspection instead of
    silently falling back to the synthetic drill. The native loop
    dropped 3 ticks by frame 9 at 15 Hz and 10 by frame 32.
    At 60 Hz it dropped none in 121 frames. With mixed intervals
    it reached point at tick 756 with 7 dropped. The 16-tick cap
    and microsecond rounding are unchanged. The front, back and
    portrait shirt edges remained continuous. Confirmed the error
    on missing frame, all 71 tests and build passed. Next, check
    the same motion from the receiver's end in both details.

67. The receiver was hidden and all rays targeted the server. Select
    `side=1` to follow the opposing kit with actor-relative camera
    angles and audit its own meshes. Across four browser runs the
    red kit stayed clear on 12,336 top and 10,848 collar checks.
    Minimum gaps were 10.76 and 5.83 mm respectively. Three middle
    and 702 lower rays missed, with no negative matched gaps.
    The compact profile exposes the separate seat panel join. The
    71 tests and build passed. Next, make this browser regression
    directly runnable rather than requiring manual dataset checks.

68. After building WASM, run `node tests/cloth/rally.mjs` with
    Chromium available via CHROME. The local Vite test checks both
    athletes, both widths, contact progression, material binding,
    posed triangles, complete top coverage and collar intersections.
    The four renders showed clearance at both hemlines and a visible
    shoulder join on the red kit. The test passed with 12,816 top
    and 20,352 collar samples, minimum gaps 10.01 and 5.82 mm.
    There were 18 uncovered middle and 1,181 uncovered lower rays,
    no negative matched gaps, and no reversals or collapses. All 71
    tests and the build passed. Next, separate the skinned shorts
    panels' shading error from their geometric overlap.

### Lighting on blended fabric panels

69. The upper leg highlight disagreed with the geometry during a
    deep plant. The maximum angular errors measured on the two
    sides of the shorts were 1.533 radians match and 1.498 compact.
    Reconstruct normals from the actual posed triangles around the
    blend into the hips. Errors fell below 0.000002 radians on both
    cuts. All 73 tests, build and the four-view native Chromium
    regression passed. The blue thigh catches more light and the
    red front panel less. The overlapping panel edges remain visible.
    The previous production entry passed at 960×540 and 390×844
    including pause and restart. Next, measure fast display intervals
    that end between solver steps.

70. At 240 Hz the rendered thighs diverged by 0.230 and 0.207
    radians between steps. Track joint rotations independent of
    acceleration, and refresh only the normals during these partial
    frames. Both errors are now under 0.001 radians without a change
    to position buffers. All 75 tests, build and browser regression
    passed. Four lower-frequency views remained byte-identical to
    cycle 69. Next, check the blend from the waist to the torso
    with the actual runtime skin weights.

71. A low return produced errors of 0.431 and 0.410 radians at
    the waist. Resolve all triangles spanning different bones from
    the fitted skin weights. Skip single-bone regions. The new
    low-return checks passed within 0.001 radians in both details.
    The red compact front now reads lighter under the raised arm.
    The shoulder edge remains sharp. All 77 checks, build and four
    browser views passed. Next, remove the repeated bone transforms
    shared by distinct rows of the same garment.

72. The match and compact authored kits each have 63 nonzero
    influences across distinct jersey weight sets and 19 on the shorts.
    The corresponding sets reference only seven and three bones.
    Cache the per-bone matrices and prebind the influence lists.
    All 77 tests and build passed. The four renders were identical
    to cycle 71. In 32 measured Chromium batches of 64 publishes,
    normals matched exactly but match median time was 0.242 ms
    versus 0.233 previously, so no speedup established. Next, profile
    the separate point objects and triangle corner references.

73. Two alternatives for storing face corners made the match
    median slower (0.328 to 0.494 ms and 0.347 to 0.519 ms).
    Neither is included. A separate partial-frame check found a
    0.079 and 0.077 radian error after a 14 mm spine translation.
    Compare shifts among joints so relative translations update
    the normals and a common translation alone does not. Both cases
    passed within 0.001 radians without changing positions. All 79
    tests and build passed. All four native views were byte-identical
    to cycle 72. Next, verify the combined work at the production
    entry and measure the added cost of correcting all three panels.

74. The opening frame of the real animation and character modules
    reached 3.009 radians match and 2.994 compact before the first
    nonzero step. Apply the retarget before binding the garment on a
    discovery frame, including at zero elapsed time. The maximum now
    stays below 0.001 radians on both kits. In two Chromium opening
    views the paddle masks part of the waist but all top gaps exceed
    13 mm. The four native rally views, 81 tests and build passed.
    The preceding production entry paused at tick 592 and restarted
    at 144. Next, recheck the opening pose and sustained frame cost
    on the synchronized branch with the full arena.

75. Synced to 8c8f392 including the revised serve, arm, head and
    animation. The fixed-period swing missed the third contact. The
    receiver struck at tick 332 rather than 342. Schedule a single
    reply 121 ticks after that actual event, keeping the command
    strength and lateral input. The third contact was at 0.9245 m
    at tick 471. All four native Chromium runs reached 139, 332,
    471. The blue V and rear red piping are visible and clear.
    With unchanged criteria 12,816 top and 20,352 neck samples
    had zero misses or intrusions. Minimum gaps were 7.29 mm top
    and 7.98 mm neck. One middle and 778 lower rays missed, with
    zero intrusions among matches. All 81 tests and release passed.
    The shoulder and seat joins are still visible at close range.
    Next, verify the public tree and production entry at both widths.

## Direction and settling at 8f98c20

The [reference ledger](../reference/calibration.md#timing-and-movement)
records 25 fps windows. The rally capture uses that cadence. The fold
amplitudes, time constants and test movements below are design choices.
The distances describe the game meshes and test rigs.

76. Flexing one thigh by 0.77 rad originally produced no local gathering.
    Measure each upper leg relative to the hips and taper the oblique
    crease before the seat and folded hem. The peak on the flexed panel
    reached 5.65 mm on match and 5.32 mm on compact. The opposite leg,
    seat and trim stayed fixed in bind space, including after a turn.

77. Reversing a torso twist changed ridge depth along the same lines.
    Select opposing diagonals by signed rotation. In a cylindrical test
    at ±0.54 rad the correlation of vertical and circumferential fold
    gradients was +0.859 and −0.891. Subtracting the off-axis rotation
    terms also removed a 1.46 mm false ridge on the stretched side
    during a pure diagonal lean.

78. Clipping acceleration per axis steered a sharp diagonal impulse.
    Cap its magnitude at 48 m/s². For a (102, 0, −42) m/s² pulse the
    direction error of the mean hem lag fell from 0.328 rad to below
    0.001 rad on both test panels.

79. The pinned-neck test jersey jumped 6.13 mm on a sudden bend.
    Exponential relaxation of pose loads gives 2.61 mm after 1/60 s
    and 6.12 mm after 200 ms. Residual depth 200 ms after release was
    below 0.008 mm at 60, 120 and 240 Hz. Replay cuts still reset
    immediately. The time constants are 30 ms for the jersey including
    its sleeves, and 22 ms for shorts and standalone sleeves.

80. At 240 Hz a pending impulse lost half its effect switching to full
    detail and doubled switching to distant. Rescale the accumulator
    with the step duration. Switched and steady runs now agree at
    0.625 mm full and 1.250 mm distant on the first solve.

81. During a planted step, the compact lip approached match skin within
    0.12 mm. Inflating the lip alone reversed triangles. Instead, track
    the slope of the thigh's elliptical support plane as the lip slides.
    Across 180 frames per garment and skin pairing, all 230,400 rays
    through vertices and edge midpoints hit the posed thigh. The minimum
    gap was 1.98 mm with no reversed or collapsed shorts triangles.

82. An active-index table was slower in the browser. Keep a bulk copy
    and skip inactive rows. Across 60 interleaved batches of eight
    updates, median CPU time for both players on this host went from
    1.89 to 1.91 ms for full match and 0.79 to 0.78 ms for distant
    compact, excluding rendering. No speedup established.

83. After a synthetic 23 cm sidestep in 280 ms, extra damping near the
    fitted surface reduced full-detail rebound from 5.96 to 2.53 mm on
    the jersey and 3.55 to 1.80 mm on the shorts. Peak jersey travel
    remained 25.39 mm, down from 25.84 mm. Every tested hem point was
    within 0.5 mm of rest by 280 ms after the stop at both solver rates.

## Browser verification

![Return and recovery, base on the left and revised cloth on the right](14-cloth-rally.webp)

The close-up uses the native WASM rally, Three.js players, animation and
textile material with the inspection camera and lights. Watch the blue
jersey above the hip and the front of the raised thigh. Left is
`8f98c20` and right is the revised solver. The clip shows frames 38–64
(ticks 364–614) at half speed. All 64 frame ticks and contact histories
matched, with contacts at 139, 332 and 471. Across the revised sequence
including the initial pose, 249,600 garment triangle samples had no
reversals or collapses relative to the posed mesh.

Run `npm run release`, then
`SEQUENCE=/tmp/cloth-after node tests/cloth/rally.mjs` to write the 64
browser frames and their audit data. For a comparison, use the same
`tests/cloth/inspect.ts`, `leg.ts` and `rally.mjs` on the base checkout
and a separate output directory. The clip crops each 800 × 680 frame
to 512 × 590 at (144, 90), pairs both views and scales to 736 × 424.

Across the four standard rally views, all 102,528 thigh samples hit.
The minimum gap increased from 1.14 to 3.05 mm. All 12,816 upper belt
and 20,352 collar rays hit, with minimum gaps of 7.13 and 7.98 mm.
The middle belt had no misses. On the lower ring, 655 of 12,816 rays
missed the overlapping jersey, down from 778. No matched ray showed
an intrusion. These sampled clearances do not cover self-contact or
arm-to-torso contact. The shoulder and seat joins remain visible up close.

The release entry also ran separately at 960 × 540 and 390 × 844.
In a 60-frame exhibition run with serve, lateral steps and a return
input, both releases presented identical tick sequences ending at 576.
