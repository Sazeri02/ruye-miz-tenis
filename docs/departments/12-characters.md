# 12 · Athlete modelling

Baseline 103eb86. The game shell displays the revision and tick rate. Until it
loads departments, visit `/tests/characters/` under `npm run dev` to exercise
the same createModule and frame entry points. Drag to orbit, scroll to zoom,
set `?side=0&angle=145` for the near player, `?face&angle=45` for a close-up,
or `?match` for the two players. Automated checks use `npm test -- tests/characters`.

## Integration

The scene contains athlete-0 and athlete-1. Both start in a ready pose.
Local +Z faces the table, +Y is up, right is anatomical −X. Positions are metres.
Each frame updates the root from the snapshot without resetting animated bones.
The module exposes athletes[side].bones with hips, spine, chest, neck, head and
left/right UpperArm, LowerArm, Hand, UpperLeg, LowerLeg and Foot names in
lower camel case. Bind joint transforms are in src/characters/rig.ts.
Each player has one shared skeleton and individual skinned mesh surfaces named
skin, jersey, shorts, shoes, eyes and hair. The app owns the camera and draw loop.
The two kit designs are original. The director measured athlete height at about 25–30% of a wide match frame. The 25 fps sample showed asymmetric bent knees, trunk rotation, short recovery steps and a return to upright after the point. These are secondhand observations. No footage is included.

## Iterations

1. The seed had no player geometry. Implemented both complete rigs, skinning,
   kits and the browser fixture. Three Vitest checks and npm run build passed.
   Chromium WebGL at 500 × 700 showed 15,250 triangles and seven draws for one
   athlete including the floor. Front, side, rear three-quarter and face views
   exposed scalp intersections on both players, pointed nostrils, broad blurred
   trim, a gaping collar and featureless shoes. Next, rebuild the hairline.
2. At c810617 the crown pierced the cap. Sampled the same skull sections for
   scalp and hair, with different sweeps and 72 tapered locks at match detail.
   Inspected face, profile and near-player rear oblique in Chromium. No exposed
   patches visible in these views. 23,792 athlete triangles, still six draws,
   or 16,288 triangles at compact detail. The profile shows detached-looking
   eyes and nostrils. The animation rig has since appeared on its own branch
   with a −Z forward convention. Next, retarget and test with that rig.
3. At 0d5c320 the rig was static and fallback soles hovered 16.87 mm.
   Added a parent-first IK adapter with +Z/−Z bind corrections, garment tags
   and floor calibration. Fallback soles now measure −0.002 mm. Four tests
   pass including a hand-target check within 1 µm on a synthetic rig. A
   temporary combined checkout of animation 0921539 and cloth 06f7653 ran
   with `?rig` at the fixture route. Chromium confirmed both rigs moving into
   the stance at frame zero. Front, profile and rear oblique views revealed
   hanging fingers and the waist piercing the jersey. Next, fit the hand to
   the grip and inspect it with a physical handle.
4. At 426303d the hand hung down independently of the handle. Rebuilt
   the right palm, thumb, index and three wrapping fingers around the rig's
   grip origin, kept paddle rotation, and relaxed the free wrist. The
   `?rig&grip` fixture adds a 106 mm test shaft and 152 mm test disc.
   Front and rear obliques on both players show the index and thumb on
   opposite faces and three fingers across the shaft. These fixture props
   are not production equipment. The IK test now also checks orientation
   within 1 µrad. The wrist looks narrow at extreme angles. Next, address
   the garment intersections and trim.
5. At 1d1e3e7 the collar had a visible void, the waistband cut through the
   back and trim blended into broad bands. Added an inward collar return,
   folded cuffs, asymmetrical yoke, narrow piping, waist folds and earlier
   pelvis blending. Inspected front, rear, side, two obliques and collar.
   The first revision still clipped thighs at the front. The revised hem
   clears them in the sampled poses with animation 0921539 and cloth 74d9545.
   25,740 match and 17,964 compact triangles, six athlete draws. Some
   pinching remains where shorts meet the pelvis. Next, refine facial surfaces.
6. At 0645b05 the floating alae and exposed eye globes were conspicuous in
   profile. Replaced both with a denser sculpted face, inset curved sclerae,
   tapered lids, continuous lips, ear folds and distinct jaw widths. Front,
   17°, 32°, 46° and 74° views in Chromium confirmed flatter eye profiles
   and removal of the separate nose bumps. Final close-up with animation
   c2619b3 and cloth a4d3e2b drew 29,588 athlete triangles. The eyelids and
   ears still look simplified in close-up. Next, model the footwear.
7. At 2dd204b featureless shoe uppers and open soles showed in profile.
   Added closed outsoles, heel counters, tongues, five rows of crossed laces
   (three on compact) and raised side reinforcements. Inspected the
   `?rig&foot` fixture at 5°, 50°, 72°, 110° and 185°. Lowered lace ends
   after the first views. Six draws per athlete, 31,060 match or 19,380
   compact triangles. The heel view shows some sock rim faceting. Next,
   check motion, compact rendering and shoulder compression through contact.
8. At 5da6e9e the mobile athlete used the same 31,060 triangles as desktop.
   A separate assembly with architecture cd4afab, engine cb1ad35, animation
   c2619b3, arena c62c30d, rendering d1712b4, lighting 7d70487, broadcast
   8884517 and cloth a4d3e2b passed Emscripten 4.0.10 release and Chromium
   entry checks at 960 × 540 and 390 × 844. The 30-test animation, character
   and cloth assembly also passed. Added responsive buffer swaps with stable
   garment topology, a smaller mobile scalp and a resize stress test. Compact
   startup now uses 15,924 triangles per athlete. A desktop-to-phone resize
   retains desktop cloth resolution to preserve live simulation. Inspected
   front, rear and face views with the compact fixture. Fine locks disappear
   on close-ups. Next, examine the posture and silhouettes at contact.
9. At a7ac58c the overhead swing showed a pinched wrist. A regression test
   on that revision reproduced a 12.60 mm cross-section. Added two skin-only
   wrist helpers to the 17 animation joints, attaching the forearms to the
   palms while preserving their twist independently of the blade. All 300
   opposite-point measurements now exceed 51 mm over 25 paddle orientations.
   Inspected the animation branch's shuffle smash (tick 208), forehand (212)
   and serve (203) in Chromium. The visible pinch is gone. All three showed
   0.0 mm control-rig residual at display precision. The arm extends from a
   loaded, wide stance as in the qualitative reference observations. No direct
   motion capture is claimed. Next, check shoulders and sleeve shading.
10. At b70cae8 the garment surface was uniform, even when the material
    library was present. Added UV islands for the jersey, sleeves and shorts
    with split seam vertices and averaged normals. The optional material
    adapter requests independent painted textile, skin, hair and eye
    materials while leaving shared map ownership with the library. Six
    tests now pass including UV continuity. With materials 53479a1, the
    `?materials&rig` Chromium fixture used MeshPhysicalMaterial. The front
    and rear obliques show knit detail and the collar close-up revealed a
    tiny shoulder pinhole and bright hair sheen. Next, address these two
    defects and recheck deformation in the loaded pose.
11. At 16f066b a tiny gap remained at each sleeve pole and the crown
    highlighted almost white. Closed the poles with UV-local wedges, closed
    the scalp, added combed relief and tuned hair roughness. The first cap
    layout failed the seam test. The new wedges preserve a local texture
    interval and all six character tests and 55 combined tests pass.
    Compared `?rig&materials&face&angle=35` frames in Chromium at 500 × 700.
    Blue-dominant pixels in the red shoulder region (44,598)–(72,620) fell
    from eight to zero. In the crown region (225,91)–(295,114), the 95th
    percentile of pixel mean RGB fell from 227 to 142 on a 0–255 scale.
    Next, check high-rotation shoulder volume and arm anatomy.
12. The cycle 11 production smoke test timed out while other Chromium renders ran. The
    isolated rerun on f4901b0 passed 960 × 540 and 390 × 844, ticks 176 and
    448. Combining animation 04511f6, cloth 67f8731 and materials 53479a1
    passed 79 tests. The WASM replay at tick 29 and an 80° close inspection
    exposed a 7.13 mm ball-to-palm gap. Recontoured the free palm to fit
    the 44 mm up and 68 mm forward presentation offset. Triangle-distance
    checks now measure under 0.01 mm absolute clearance in both detail
    presets, without moving the simulated ball. Rechecked both athletes in
    Chromium using `?rig&palm&angle=80` and `?rig&palm&angle=-70&side=0`.
    Fingertips remain curled and a few tip apertures show through. Next,
    remove degenerate poles and close exposed fingertip geometry.
13. Mesh inspection at 1b76e53 found 400 match and 368 compact zero-area
    triangles at collapsed grid boundaries. Reuse coincident grid vertices,
    skip redundant triangles and round and cap each fingertip. Both presets
    now have zero faces under 1e-14 m² (31,009 and 15,817 triangles).
    The eight character tests pass. Chromium at palm 12° and grip 140°
    shows closed tips but conspicuously curled service fingers. Next,
    articulate the free fingers to present an open hand.
14. The free hand curled over the service ball on b2f6355. Two skin-only
    flexion joints per finger now open with the palm normal, leaving the
    17 control joints unchanged. Nine character tests pass. A 21-angle
    sweep lowers the fingertips monotonically from >20 mm curl to <3 mm.
    Chromium palm 12° and compact 74° show a clear ball and extended
    fingers. Free-hand views at 22° and −70° show relaxed curl in rally.
    Next, measure grip alignment in the release replay at tick 568.
15. A correct joint could conceal a displaced skin bind. Added a WebAssembly
    replay to the fixture using the production paddle and a separate bind
    landmark. A test detects an injected 25 mm bind error. With all source
    departments present, build WASM and visit
    `/tests/characters/?trace=568&side=0&grip&angle=55`. Use a multiple of
    four through 720. The canvas data-trace includes the maximum discrepancy
    for fully hand-weighted vertices relative to the handle. The portrait
    view without grip now hides the other paddle and frames the bent torso.

    Reproduction used cf14115 plus engine 9d2f01a, AI 84634f1, broadcast
    2d26989 and animation f27b800. Unmodified QA_RELEASE view failed at
    78.0503 mm at tick 568 with b2f6355. The skinned hand tracked the
    animation RightHand within 3.8e-16 m. Animation bd9e90e restored grip
    without changing our −130 mm target or the 20 mm limit. On 1dc9a72
    with animation 38e59c8, the original check now passes with 142 rally
    frames per width, zero misses, maximum joint residual 1.67e-15 m.
    Chromium at 1280 × 720, 844 × 390 and 390 × 844 checked 936 vertices
    per hand on 284 hand samples per viewport, residual below 2.1e-15 m.
    This measures alignment with the intended bind, not grip pressure.
    Ten unit tests passed. The deep lean shows a pinched waist and a sharp
    wrist fold. Next, improve the wrist-to-palm transition under flexion.
16. The low return exposed an abrupt wrist end. Rounded the carpal
    transition and fitted a rolled sweatband to the same forearm weights,
    sharing the sock material. In the initial fit, animation f1040a0 and
    the review 7 replay put cuff vertices inside the blade on 4 of 284
    hand samples and underlying wrist vertices on 3. A flexion-dependent
    attachment at the heel of the palm removed all sampled vertex hits at
    1280 × 720 and 390 × 844. Inspected the rendered low pickup from 55°
    and −77°. A test retains the tick 560 forearm-relative pose in both
    presets. Vertex sampling cannot exclude every triangle intersection.
    QA_RELEASE view and 11 character tests passed, zero grip misses at all
    three widths. Six draws, 31,809 match and 16,393 compact triangles per
    model. Next, check the deep-lean waist and shoulder volume.
17. The cycle 16 production assembly (cf14115 with engine 2e8ec55,
    AI fedc20a, animation da1f829, lights d139464, arena 9667abd, cloth
    865374d, broadcast c7b7544 and characters 72cdf5e) passed release,
    12 tests including QA view and both entry sizes. Ticks 176 and 448,
    pause 608 and reset 132. The ready view at 960 × 540 showed a table
    about 31% of frame width and athlete height about 32% of the frame.

    In the review 7 low return the waist bent abruptly. Redistributed
    six torso loops and widened the hip-to-spine blend after comparing
    36 transition intervals. Over 40,896 compact longitudinal samples
    in Chromium the largest bend below the chest fell from 78.37° to
    41.84°, with minimum opposing diameter 208 mm. The independent
    mirrored lean regression improved from 86.65° to 48.04° on match
    and reached 48.73° on compact. Combined tests with animation da1f829,
    cloth 865374d and materials 53479a1 passed 101/101. Front and back
    at 30° and 147° show a softer shirt fold. Next, address the upper
    shorts panel crossing the jersey on the bent leg.
18. Deep step-in poses on ed29ced let the rigid upper shorts panels project
    past the hem at the front. There were 37 vertices above the nominal
    17 mm line relative to the hips across 284 poses in the compact
    review 7 replay. Eased the seat into the legs and distributed the
    thigh-to-hips weights lower on skin and shorts together. The peak
    reduced from 47.12 to 9.65 mm. Zero sampled leg-panel vertices above
    the line. This is a height proxy, not a guarantee against intersections.
    Inspected both sides in Chromium at 30° and 147° without the cloth
    solver. The 13 local tests pass, as do 105 tests with cloth 491050e,
    animation da1f829 and materials 53479a1. Next, inspect the moving cloth
    in the production view and address visible faceting in close-ups.

## Broadcast close-ups

1. At c5fde23, the sclera obscured the nose-side edge of each iris.
   A ray 3.5 mm off the eye centre hit a light surface with linear red
   0.571 instead of the dark iris. Modelled pupils and irises concentrically
   on the curved eye surface, eased the lid arcs and shaded the limbus.
   The new ray test passes in both detail levels, keeping sampled iris
   red below 0.15 with at least 0.2 contrast against the sclera.
   Chromium front and 29° views show both edges of the iris. The new
   geometry costs 92 fewer match triangles and 200 fewer compact ones.
   Next, soften the sharp brow shapes and facial contours.
2. The tubular brows cast a blocky shadow above each socket. Replaced
   them with tapered arches keyed to the frontal bone, recessed the edges
   and adjusted the cheek, chin and jaw transitions. Rays across both
   brows measure 0.78–1.89 mm above the underlying ridge in the two
   presets. Inspected the two faces at 0°, 12°, 29° and compact 48°.
   The new brow silhouette is finer but the eyes still stare straight
   ahead. Next, track the incoming ball within the socket.
3. A fixed pupil could not converge on a close ball. The two iris bones
   now follow the ball in head space, after the animation pass. Movement
   is bounded to ±3.2 mm horizontal and ±0.85 mm vertical. An off-axis
   unit sweep tests convergence, recentering and the bounds after parent
   rotations. 16 character tests passed. Chromium at look −1.8 and 1.8
   showed the gaze following the head turn, with the near iris visible
   from both sides. Next, close the eyelids during breaks in play.
4. Fixed eyelids made between-point close-ups look frozen. Added two
   skin-only lid controls, including weighted lash lines and an asymmetric
   close/reopen envelope. At 240 Hz the lids descend over 16 ticks and
   return by tick 44, staggered between athletes. Blink timing is an
   artistic choice, not a measurement. The ray test checks that skin covers
   the centre of each iris at full closure and recedes when open. All 17
   tests pass. Chromium showed closure at step 18 and partially covered
   pupils at step 8. Next, address the geometric lip seam and nostrils.
5. The side profile showed a flat, outlined lip and tiny reflective nose
   patches. Fit the lip and nostril contours to interpolated skin sections,
   rolled the vermilion and darkened the recessed apertures. Inspected
   19° and 70° profiles and the new `?face&macro` view in Chromium on
   integrated main 0b0176b. Removed a bright edge on the nostril rims.
   Eight paired face/lip intersections per model and detail showed peak
   sampled separation below 1.64 mm. 31,857 triangles in match and
   16,237 in compact, six material draws. Next, improve the hairline,
   ear silhouette and shading in broadcast profile views.

## Hair and head silhouette

1. The original round cords repeated at regular intervals, with a bright
   speck on the rear crown. Replaced the cords with tapered bowed strips
   and fitted the shifted part to the trailing side of the skull. A first
   strip pass worsened the exposed patch. In the same 35 × 35 rear crop at
   165°, warm pixels rose from 3 to 26, then dropped to zero after the
   coverage correction. A separate downward ray grid over the crown had
   one exposed sample at −3.67 mm before adjustment and none across 718
   samples afterwards, minimum vertical margin 4.05 mm. Inspected 54°,
   117°, 147° and 165° in Chromium. Match dropped to 31,281 triangles,
   compact rose to 17,005. Next, align highlights to the two cuts.
2. The athlete did not supply hair tangents, disabling anisotropy on
   high-tier materials. Reused the material library's scalp frame and
   projected neighbouring strip samples into the tangent plane for
   individual locks. Verified unit length, orthogonality and handedness
   after match → compact → match swaps, maximum error 4.19e−8. The 95th
   percentile of grayscale values over a fixed crown crop (x 185–279,
   y 90–144 on a 480 × 450 viewport) changed from 71 to 64 at compact
   54° and stayed at 40 on the 165° rear view. The ear still reads as a
   raised oval. Next, sculpt its rim, bowl and lobe.
3. Profile views showed a circular ear pad with the hair cutting through
   the top. Sculpted a continuous shell from the concha to the helix,
   added a short antihelix and tragus and notched the hairline. The old
   surface failed the lateral ray test with hair 2.97 mm in front of one
   sampled ear location. Both cuts and detail levels now expose the rim
   and bowl on both sides, with over 4 mm of relief. Chromium at 83° and
   compact −96° showed a clean groove. Rechecked 90° and compact −118°
   after embedding the ridge tips. Next, eliminate the neck seam.
4. The head and neck were separate lofts with a hard intersection behind
   the ears. Rebuilt the lower skull, chin and neck as one indexed surface
   with angle-dependent neck weights. A first pass produced an abrupt notch
   below the chin, corrected by easing the throat with two additional rows.
   The nape connectivity test now finds one connected mesh in each preset.
   Inspected 90°, compact −118° and a tracked head turn at 145° in Chromium.
   Removed two hidden scalp rows to stay below 32,000 triangles in match.
   Next, refine the hard hairline and nape taper.
5. The lower cut ended abruptly and used full head weights above the
   articulated nape. Added asymmetric fringe and graded the stubble
   colour and lift along each lock. Shared the neck falloff with the scalp.
   Across 454 posed samples at ±0.75 rad yaw and 0.2 rad pitch, rigid
   attachment would drift up to 7.44 mm from the interpolated skin
   response. Measured at most 0.109 mm after blending. Inspected rear
   and turned profiles at 165°, 54°, 164° and 135° in Chromium, including
   compact. The chin and nape stay connected. Compact still shows angular
   edges around the ear. Next, check the shoulder and upper-arm transition
   in a loaded pose under cloth deformation.
6. The V neckline exposed a plain cylinder with a visible ring across
   the throat. Moved the budget of five hair locks to two neck rows and
   modelled the paired neck muscles and central prominence. Frontal
   surface rays measured 5.24 mm relief in match, 5.21 mm in compact and
   a maximum 0.28 mm left/right difference at ±31 mm. The total is now
   31,913 or 17,977 triangles per athlete. Added optional cloth replay
   and collar inspection at `?trace=288&cloth&collar&angle=25&side=0&materials`.
   The full-body inspection view now tracks the floor and crown, keeping
   the planted shoes in view at tick 432. Chromium inspection used WASM
   built with engine a7753ba and opponent 32eb579, animation cc388b9
   and cloth 4f15f7d in an isolated assembly. The neckline stayed covered.
   The overlapping sleeve cap still shows a hard edge where it meets
   the chest. Next, examine the cap under rapid arm elevation.

## Shoulder and jersey construction

1. The old shirt had a second crest above each shoulder in the powered
   forehand. Lowered the cap, adjusted the chest weighting and tilted
   the sleeves down over the deltoid. Sampled six transverse shoulder
   profiles at 5 mm intervals per detail level. Maximum uphill step from
   the preceding low fell from 4.34 / 4.32 mm to zero, maximum second
   difference from 3.40 / 4.66 to 1.49 / 1.76 mm. Inspected real WASM
   replay with animation cc388b9 and cloth 4f15f7d at ticks 288 and 392
   in Chromium. The new silhouette slopes down from the neck but a bright
   patch remains at the junction with the darker sleeve. Next, match
   the panel colours along the curved shoulder.
2. The chest and sleeve had different dye rows across the same shoulder
   surface. Defined their falloff in shared bind-space height. Across
   370 top-down samples per detail level on the red shirt, the maximum
   change in the linear red channel over 3 mm fell from 0.351 to 0.0102
   in match and 0.0112 in compact. Inspected loaded front, compact rear
   and serve at ticks 288, 392 and 80. The hard two-tone patch is gone.
   Light still breaks at the seam. The serve also reveals a sharp elbow
   fold. Next, inspect how much the sleeve compresses on a lifted arm.
3. A raised, internally rotated arm reduced opposing sleeve diameters
   to 54.4% of their original span. Added two internal shoulder supports
   with half-angle motion, fading near ambiguous 180° turns. Eased the
   weights over the upper part of the sleeve. A wider trial showed a
   skin patch in the tick 80 serve. Adjusted the start of the falloff
   and checked that view again in Chromium. The minimum diameter in the
   four-angle stress test is now 87.79% of rest. Inspected compact
   tick 392 from behind too. The existing 17 animation joints, cuff
   weights and garment buffers remain in place. Next, measure exposed
   upper arm area and the sharp peak under extreme flexion.
4. Service tick 80 still had a pointed sleeve on the lifted arm. Captured
   its joint transform in the browser and measured the direction change
   across the outer panel. Removed the hidden skin extension above the
   biceps and distributed the support over a longer section of cloth.
   Peak bend dropped from 69.17° to 46.38°. At least 5.60 mm covered all
   22 outward rays at the upper skin edge in the skinned serve pose before
   cloth simulation. Minimum diameter across the wider stress test is
   now 85.9% of rest. Inspected the live solver at ticks 80 and 212. No
   exposed patch in those views. The new red shirt still has a hard
   transition inside the collar. Next, improve the ribbed neck binding.
5. The old front body panel rose above its own neckline and folded down
   19 mm with a 147.8° bend, hiding part of the binding. Eased the cut
   over the last three chest sections, shaped the V and raised its inner
   welt. The inspected rows now rise by at least 11 mm (rounded) with a
   maximum bend of 33.81° in match and 39.63° in compact. Restricting
   the welt lift to the front retained the shoulder profile tolerances.
   Inspected ticks 212 and 80 with the live cloth solver. The red and
   blue shirts show a continuous V in those views. A tonal seam remains
   near the armpit. Next, check elbow volume during fast recovery.

## Arm geometry in service and recovery

1. In a 720-tick service replay on integrated checkpoint a079f7d, the
   smallest measured opposing elbow diameter fell to 53.0% of rest in
   compact. Saved four worst joint rotations in a geometry regression.
   Extended the shoulder support technique to the elbow, retaining
   the original grip and wrist pivots. On those same poses, the lowest
   diameter now exceeds 87.3% across both detail levels. Inspected live
   cloth in Chromium at ticks 304 and 44 with the new elbow view
   `?trace=304&cloth&materials&side=1&elbow=left&angle=70`. The outside
   point is still too sharp. Next, round that transition.
2. On the outside of a flexed elbow the longitudinal surface direction
   changed by up to 73.58° at a single ring. Added two contour rows
   and quarter-turn supports around each elbow. Reduced the cuff to
   20 radial sections in match to keep the triangle budget. Peak
   bend on the same stretched skin strips fell below 39°. Inspected
   ticks 304 and 44 again in Chromium. The point is rounder, but tick
   304 shows a small dark notch inside the elbow. Next, quantify
   and reduce self-intersection in the flexor crease.
3. The notch was a mesh crossing. A finite edge-to-triangle test found
   160 intersecting non-adjacent triangle pairs across the four recorded
   poses and both resolutions. Widening the blend to 254 mm removed
   intersections but left the arm looking overly curved. A sweep of 180,
   200, 210 and 220 mm yielded 118, 61, 16 and zero crossings respectively.
   Retained 220 mm. Inspected the final bend at ticks 304 and 440 in
   Chromium with cloth. The crease reads as a fold again. Next, resolve
   the angular transition between biceps and elbow and check more poses.
4. The transition between forearm and biceps still showed straight
   facets and a uniform elliptical section. Added a row at 1.099 m,
   modelled asymmetric extensor and flexor volumes and separated the
   upper-arm muscle profiles. The first relief pass reintroduced 13
   crossing pairs. Tapered the relief, slightly widened the blend to
   226 mm, then verified zero on all eight saved cases. On the longer
   1.04–1.25 m test section the largest outside turn fell from 34.39°
   to 30.23°. The cuff uses 18 radial sections in match. Inspected live
   compact ticks 304 and 568 in Chromium. Next, exercise the full
   service and recovery window beyond the four saved rotations.
5. New full-replay checks initially found 70 affected arm samples among
   5,792 in the inner elbow region, including the far free arm at tick
   508. Extended the tested span from 1.039–1.251 m to 0.985–1.303 m and
   added a flexion-dependent skin offset along the separation direction.
   The pivot and all hand vertices keep the grip transform. The four
   720-tick WASM traces at 60 Hz now report zero crossing samples on
   both arms of both athletes in match and compact. Checked the tightest
   folds at ticks 508 and 452 with cloth in Chromium. To reproduce use
   `?trace=508&scenario=centre&side=1&elbow=left&angle=80&cloth&materials`.
   A tight bend still looks rounded. Next, check every simulation tick
   and the cuff boundary.
6. Four-tick sampling and a static inspection frame could miss short
   folds. Added one-tick sampling and a moving inspection view driven
   by the release simulation. The fixture presents every sample in the
   requested interval before advancing, including on a slow GPU. It is
   for visual inspection and does not measure simulation speed.
   Chromium presented all 14 consecutive 240 Hz samples at ticks
   500–513, tracking the elbow with cloth, and all ten 60 Hz samples at
   ticks 424–460 of the wide return in the full-body view. The 240 Hz
   crossing audit found zero failures among 23,072 arm samples across
   four inputs and both detail levels. This checks the specified
   elbow region, not arbitrary contact against other body parts.
   Next, address the discontinuity at the base of the grip thumb.

After a release build, run
`CHARACTER_HZ=240 QA_RELEASE=1 npx vitest run tests/characters/rally.test.ts`.
Start the dev server and open
`/tests/characters/?side=1&angle=80&elbow=left&from=500&trace=513&hz=240&scenario=centre&materials&cloth`.
Remove `elbow` for a full-body view or use `grip` for the paddle.
Omit `from` to inspect only the final pose. The default 60 Hz replay
requires multiples of four for both tick numbers.

## Grip anatomy

1. The palm used two visibly intersecting ellipsoids. The largest
   pad penetrated a grip facet by 3.27 mm at a sampled vertex. Replaced
   both pads with one closed loft, shaped against the twelve-sided,
   tapered handle in paddle space. The minimum sampled plane clearance
   is now +0.15 mm, with ten palm vertices less than 1 mm from the
   handle. Inspected the original release paddle at opening tick 44
   and centre tick 508 in Chromium. The palm is continuous. The three
   curled fingertips still read as identical tubes. Next, shape them
   individually and measure handle contact across each finger.
2. The three curled fingers had identical 18.61 mm spans near their tips
   and sampled positions up to 3.55 mm inside the grip. Recut each wrap,
   with distinct lengths, diameters and joint bends. The measured spans
   now step down from 19.85 to 18.48 and 16.46 mm. Closest sampled facet
   offsets are +0.45, +0.56 and −0.18 mm respectively. Chromium views at
   44 and centre 508 show graduated knuckles. The old nail ovals still
   appear as small round spots. Next, form thin curved nail plates.
3. Raised oval nail markers broke the outline of the fingers. Added
   a sampler for the exact triangles of swept surfaces and formed
   thin nail plates with tapered ends and a lighter free edge. All
   111 nail vertices measured 0.15–0.55 mm from the right-hand digit
   mesh. Inspected the three exposed plates in Chromium at 115° and
   73° on service and return. The thumb still has a rounded marker
   and a visible root seam. Next, fit the thumb against the paddle.
4. Sampled grip geometry left the thumb and index pads 4.05 and
   2.60 mm off the rubber respectively, and part of the thumb nearly
   2 mm inside the handle. Rebuilt the thumb with eight sections and
   a conforming nail. Bent the index farther up the blade. Both pads
   now have measured clearances below 0.66 mm against the two faces
   and sampled handle penetration under 0.21 mm. Checked front and back
   in Chromium at centre 508 and opening 44. Next, test between vertices
   and clean the remaining hard crease at the base of the thumb.
5. Vertex tests alone missed a 2.40 mm penetration between two index
   finger sections. Added a six-subdivision barycentric sweep of the
   hand triangles and eased the base of the index, thumb, palm and
   outer fingertip around the flare. Worst sampled handle penetration
   fell to 0.402 mm over 42,560 evaluations, with sampled face gaps
   below 0.67 mm. Inspected centre 508 at 115° and wide 440 at −34°
   in Chromium. The thumb still shows a tonal join with the palm.
   These measurements cover the authored hand and grip model, independent
   of physics contacts. Next, refine the open hand and wrist silhouette.

## Arm follow-up during integration

7. Candidate animation c6caa7c and cloth 628ccc0 on a079f7d introduced
   five folded-arm failures at 60 Hz during axial roll. Saved three new
   poses (ticks 412, 416 and 512), then added bounded tissue clearance
   for roll during tight bends. On that same combination all 48 selected
   checks and 5,792 arm samples passed. Inspected 416 and 512 in Chromium.
   A dark waist patch was also visible on the far player's shirt in the
   centre trace. Next, verify against integrated physics and isolate
   the waistband before changing any garment surfaces.

### Cloth compatibility after the shoulder and head revisions

Combined main 956c56e and character e93e9aa with the unchanged cloth sources and tests of PR 61 at 628ccc0 in a separate test checkout. Eight failures in twelve collar/posed cases reproduced. All browser observations below use the character integration fixture, Chromium WebGL and release simulation.

1. Two binding rows lifted the center front independently by 1.5 mm, preventing the cloth fit. Restored a common cut and added a rise regression at both detail levels. Both neckline smoothing tests now pass, including under 6% yoke strain. At tick 212 in compact detail the red front binding now rounds through the center while the stripe remains continuous. Six failures remain, starting with sleeve normals.
2. The top sleeve transferred entirely to the deltoid and chest, excluding it from garment normal correction. Added three-bone skin weights with a 94% peak half-angle influence and a continuous upper-arm contribution. All four posed normal errors (0.367–0.432 rad previously) now pass the 0.001 rad bound. Minimum sleeve volume proxy is 0.845 match and 0.844 compact. At wide tick 440 the match blue sleeve shades continuously over the raised arm. The remaining two failures concern the neck sampling layout.
3. The first six skin rings sampled the wrist and missed 504 match and 336 compact rays. Put the anatomical neck first, sample it at garment resolution, then stitch into the existing denser face. All twelve compatibility tests pass (1,280 piping checks across detail swaps, no misses or penetration, over 4 mm minimum clearance). Throat relief measures 4.84 and 4.20 mm. Rear compact tick 212 shows an angular light band at the nape to improve next.
4. Stitching on angular endpoints left broad, skewed diagonals at the back of the neck. Using angular midpoints shortens the longest cross-ring edge from 23.59 to 18.20 mm match and 34.63 to 24.93 mm compact. Worst transition triangle angle increased from 7.07° to 7.65° and 10.03° to 11.89°. Original 12 cases and all 16 focused cases at updated cloth d7888f8 pass. Rear compact tick 212 still shows a band at the skull base, so inspect the nape profile itself next.
5. Eased the back of the neck into the skull by pairing changes in section depth with opposite longitudinal offsets, preserving the jawline. The measured worst sagittal bend fell from 0.322 to 0.171 rad on both meshes. A new test limits this to 0.2 rad. At compact tick 212 the sharp rear band is softer, with some remaining turn shading. All 16 targeted cases at d7888f8 pass. Next check all cloth tests and elbow clearance on the merged engine.

### Merged engine replay follow-up

Arm cycle 8. On 956c56e with the earlier arm changes, 30 of 5,792 sampled poses had finite elbow crossings. At wide tick 416 the compact balance elbow ended in a flat corner with 121 crossings. Interpolating only the forearm swing and compensating the wrist frame preserves the rolling hand while removing the elbow frame reversal. Added four more saved poses. Chromium shows a rounded bend at 416 and a continuous flexor surface at opening tick 564. Zero crossings at 60 Hz (5,792 samples) and 240 Hz (23,072 samples). All 59 tests for cloth d7888f8 passed on 735ade3 before this arm pass. Next check for residual tissue displacement during a pure axial roll.

Arm cycle 9. A full roll with a fixed bent forearm still drove a 6.5 mm displacement of the elbow ring. Removed the roll term from the tissue offset and made it depend only on limb separation. Both meshes now stay within 0.1 mm over 25 roll steps, with numerical drift below 5e-16 m. All 5,792 release samples remained clear. Chromium presented all eleven wide ticks 412–422, ending on a rounded elbow with both grips aligned to under 2e-15 m. Next run the fresh release and combined cloth suite.

Cloth cycle 6. A wider audit with the PR 61 neckline probe found 2,431 misses in real rally poses despite the static suite passing. Rays near the chin could extend beyond the six neck rings. Shifted the lower neck attachment to the chest and blended the jaw onto the head earlier than the nape. Added a chest and jaw anchor test in both meshes. Inspected compact centre 544 and wide 404 in Chromium, correcting an early variant that pulled the chin forward. Using the unmodified d7888f8 probe at 60 Hz across opening, centre, wide and deep, both players and widths 1280/390, all 278,016 probes hit, with no negative gaps and 8.58 mm minimum. A separate diagnostic including the four adjacent higher rings returned the same minimum. This checks radial separation at the piping, not all skin intersections under the jaw. Next rerun the release suite on the exact branch head.

### Eye socket and eyelid fit

1. In match profile at wide tick 404 the lateral eye visibly projected ahead of the socket. Moved the scleral surface back by 1.3 mm and tapered both corners while keeping the central iris curvature. In the character fixture I checked opening 212 and wide 404 at compact detail. Eight measured outer corner offsets across both sides and levels fell from 3.96–4.11 mm to 0.06–0.21 mm. Added a 0.6 mm regression. The lower lid still disappears too soon into the cheek in profile. Next inspect the lid margins.
2. The lower lid vanished into the cheek at two thirds of the patch width. The last row extended as far as 9.04 mm under the face. Fit the return to the actual sampled facial surface with 0.45 mm nominal overlap. Measured terminal rows were 0.33–0.60 mm under the face across both levels and athletes. At match opening 212 the margin reaches the outer tip. At compact partial blink 10 the opening narrows but a circular lower crease appears. Next check full closure and skin depth away from the central ray.
3. At full closure the lower lid left a visible dark crescent on both cheeks. Shared the orbital skin tint function with the lid return, retaining a lighter curved centre. Raycast six vertical sections at 0.15 mm intervals for each face in each detail. The maximum adjacent linear red-channel change dropped from 20.43% to 1.52%. At compact blink 18, frontal and 42° views show a single closed margin without the lower crescent. Next inspect off-centre iris tracking in the changed socket.
4. At the limits of gaze up to six iris vertices in a three-elevation sweep fell behind the sclera (0.088 mm worst). Re-centred the pivot on the re-seated eye, matched the actual surface tangent angle and delayed the corner taper beyond the moving iris. All 2,580 projected samples over the sclera now clear it by 0.096–0.696 mm. Inspected lateral looks in both compact faces. Portions extending outside the scleral opening require a separate lid coverage check.
5. A bright pointed sclera extended into the inner corner, especially with gaze to the side. Added a tapered caruncle on the ocular grid, with more horizontal samples and a warm, shallow meniscus. Match opening 212 shows a softer medial corner. All iris samples over the white remained clear (0.088–0.683 mm). Added a broader closed-eye regression across nine gaze targets at 0°, 35°, 60° and 75°. All 26,496 eye vertex projections were covered at full closure, including the glints. Next inspect brow and upper lid shading under match lighting.

### Balance arm regression on 8c8f392c

1. The shorter recovery path left 111 of 5,792 release samples with skin crossings. The overlap was on the broad forearm and biceps, away from the elbow crease. Across 66 affected match poses, 4, 6, 8 and 10 mm of local forearm support left 4, 3, 2 and 0 failures respectively. Applied 11 mm with falloff below a 30° opening and retained four difficult transforms. All 5,792 samples now pass. Compact centre 624 shows clearance, with a visibly polygonal elbow outline still to improve.
2. The revised fold turned 44.19° between adjacent longitudinal edges at the biceps. Inserted three tapered sections and included the four new poses in the existing stretch test, retaining the 32° threshold. Worst sampled outer turn on those poses fell to 29.87°. At centre 624 the upper contour is rounder but the forearm still shows a flat edge. Next refine the forearm contour.
3. A broad flat still interrupted the outside forearm. Interpolated five contour rows from 1.06 to 1.143 m. The compact centre 628 sampled turn at the inner transition near 1.127 m fell from 26.72° to 13.42°. Worst outer turn for all four folds is now 28.25°, and all 66 earlier match failures remained clear. Removed a redundant sixth row after a 32,049 triangle match prototype exceeded the budget. Compact centre 628 shows a smoother lower outline at 18,051 submitted triangles including fixture geometry. The fold itself leaves an open space to measure next.
4. The centre-624 match fold left 41.31 mm between the closest sampled points of the 1.099 and 1.173 m rings. Brought the two quarter supports toward the crease symmetrically, reducing that gap to 12.35 mm. All 5,792 samples remained clear and the compact crop at the same tick now has a narrow crease. Next check how rapidly that correction engages across neighbouring poses.
5. A one-degree sweep measured peak upper support travel of 3.21 mm with the abrupt correction. Broadened its falloff to a 46° opening. Peak travel is 1.35 mm, below the new 1.5 mm per degree guard, with the earlier four shape and all 66 crossing poses retained. Chromium submitted all 13 consecutive frames of centre 620–632, including recovery into point phase. Grip error stayed below 2.1e-15 m. Next run clean build, native parity, release QA and the actual entry before review.
