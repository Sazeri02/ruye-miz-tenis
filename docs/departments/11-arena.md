# Department 11 · Arena

The public entry is `src/arena/index.ts` → `createModule(ctx)`. The host supplies its own lights and renderer. Run `npm ci`, `npm run build`, `npm test -- tests/arena`, then `npm run dev` and open `/tests/arena/`, adding `#side`, `#net` or `#wide` to inspect alternate views. The test fixture uses independent lighting. Renderer counters below cover one colour pass at 1280 × 720 in Chromium WebGL2 with software rendering. Shadow passes and frame time are separate.

## 01 · Establish collision-aligned court

The baseline at 103eb86 printed a tooling banner with no 3D scene. Mounted a regulation inlaid table, 205 net strands, clamp assemblies, floor and 24 rigid dark boards via the studio contract. Typecheck and production build passed. Four Vitest checks passed, including the 760 mm plane and the 152.5 mm net height and outside post offset. Chromium rendered four camera positions with 18 calls and 7,306 triangles each. The close view resolves individual crossings. The side and game views show open black space beyond the boards. Next, enclose the court with tiered seating, safe aisles and architectural framing.

The app at this revision does not load modules yet. Measurements are from the fixture calling the exported module, independent of the shared entry. No footage-based measurements were available.

## 02 · Close the sightlines

The empty horizon at c9f76ee is now enclosed by seven stepped rows on each side, 880 seat shells, rails, glazing, a rear gallery and roof trusses. A first stand inspection revealed that the glass blocked part of a stair. Recomputed exclusions using both panel edges. Chromium #stand and game views now show a clear aisle and continuous tiers. Five tests including seat/glass clearance and the build passed. Game and wide views measured 20 calls and 47,902 triangles. Empty seats still make the venue look like a rehearsal. Next, populate them with varied spectators.

## 03 · Fill the stands

At c4b2cc4 all 880 seats were empty. Added seeded spectators with varied clothing, hair, pose and orientation. Stand inspection caught incomplete lower bodies in the rear and flat faces. Added bent leg and head profiles, then reduced 378,186 desktop triangles to 218,796 by simplifying distant figures. Chromium game/side measured 30 calls, compact at 640 CSS px used 25 calls and 126,526 triangles. All 728 occupants are retained. Build and six tests passed. The figures are static, designed for court cameras. Close-ups reveal low polygon detail. The empty production lanes are especially visible at the two ends. Next, fill these with camera platforms and add officiating furniture.

## 04 · Staff the court and stage broadcast equipment

At e93c622 the end lanes were bare and spectators had no physical score indicator. Installed two railed decks, tripods and long-lens cameras, paired towel boxes and a seated official. The desk's 28 individual segments change only with authoritative point totals. Blank a side above 99 instead of displaying a misleading value. Inspected #platform, #desk, #wide, game and compact. A close desk check exposed toe penetration and poor segment contrast. Recessed the shoes and separated the light-emitting segments from ambient shading. Chromium read 10–8 at the desk and 33 calls / 222,086 triangles in game view. Build and seven tests passed, including score rollback and no redundant segment uploads. Next, address the flat expanse of flooring and monotonous LED marks.

## 05 · Finish floor and board surfaces

The fd79896 floor read as uniform red and its elevated strips could shimmer. The floor now uses a deterministic 512 × 1024 linear data texture for roll variation, welds and static contact darkening. Four foot positions and texture disposal are tested. Factoring Gaussian terms by axis cut local Node 24 construction from a median 56.69 ms to 12.89 ms over 12 samples each. Custom stroke geometry spells RUYE and MIZ on dark surrounds and equipment. Inspected Chromium game, net, side, wide and compact views. Foot contacts are grounded, the net remains open, and the marks are legible at game distance. Build and eight tests passed. Measured 33 calls / 227,714 triangles in the game fixture and 30 / 135,346 on the compact path. The shared application still shows the baseline banner at 103eb86. Next, verify the integrated host camera and lighting when available, and add subtle seated crowd response within the existing draw budget.

## 06 · Follow rallies

At 8eeb580 all spectators had fixed gaze. Added per-person yaw and nod to the 245 detailed foreground figures. Rotations originate at the neck with attached hair, using the snapshot clock and clamped ball coordinates. Sampling at 24 Hz avoids updates on repeated or paused frames. The compact path keeps static figures. Inspected #left and #right on the same camera and tick with opposing ball positions. 23,421 of 921,600 pixels differed by more than 8 levels in at least one RGB channel. No extra geometry or draw calls were added to the game view. Build and nine tests passed, including deterministic seek and unchanged official. The camera views also exposed angular seams around some elbows and repetition of the same two arm poses. Next, vary arm positions and join limbs.

## 07 · Respond to a point

At c62c30d the folded arms all used two poses and elbows separated at their seams. Joined the elbow volumes, added crossed and offset poses, and captured paired wrist transforms for eligible spectators. Point, game and match events start short applause bursts with individual timing, cancelled by a new rally. Browser inspection of #clap and #rest at the same tick found 12,350 pixels varying by more than 8 levels in a colour channel. Forearms separate at the hands and stay joined at the elbow. Ten tests passed, including pivot error below 0.01 mm and exact bind restoration. The game fixture measured 33 calls and 237,514 triangles. The animated geometry remains below the 250,000 test cap, but the full stands are submitted even behind a camera. Next, reduce off-camera work.

## 08 · Broadcast palette and framing

The studio's reference analysis places the table near 31–32% of the broadside frame, roughly 53–67% down the picture. It also identifies matte charcoal flooring, cool gallery lighting, blue playing surface and a continuous blue edge. These supplied observations changed the priority from culling to colour and composition. Converted the red mat, shaded the tiers, installed a blue ribbon behind each boundary and added a test-only #broadcast camera. The host camera is untouched.

Chromium 1280 × 720, thresholding bright line pixels below row 375, measured 425 px before and 404 px after, or 31.56% wide, y = 53.2–65.0% (about ±2 px edge uncertainty). Median floor RGB in x = 120–319, y = 430–589 changed from (161, 67, 81) to (72, 75, 82). These are renderer samples, not source-video colours. Also inspected compact and end views. Eleven tests and build passed. Broadside measured 35 calls and 237,778 triangles. Next, address camera culling and crowd detail.

## 09 · Remove hidden work

At c3febc7, 237,778 triangles were submitted on the broadside camera because each stand shared the same batch. A Three LOD hook now filters large non-shadow batches using the actual render camera and conservative local bounds, retaining stable pose indices for animation. Matrix and colour uploads cover only selected instances, and stationary views reuse the selection.

Compared Chromium captures against c3febc7 with byte equality in all four views. Broadside measured 60,962 triangles, end 54,290, side 61,392 and compact 28,756. The corresponding call counts were 35, 33, 35 and 31. Build and 12 tests passed, including repacking after a camera cut and disposal of both pose and draw resources. Counts measure geometry submission only. Next, inspect motion through repeated WebGL frames and improve close audience silhouettes.

## 10 · Foreground silhouettes and repeated frames

The close gallery at 13155e1 revealed identical head proportions and smudged facial shading. Reallocated the front half of the ring samples to jaw, cheek, lip and orbital contours, varied head proportions and hair placement, and adjusted the official's face. Inspected #left, #desk, #broadcast and compact. The foreground audience remains simplified for court distance.

Open #cuts with a fresh page to compare five changing camera and score frames in one WebGL context. The fixture records channel differences over one level in canvas.dataset.cuts. No channel exceeded that tolerance for any shot. Culled broadside submitted 64,034 of 249,586 triangles in 35 calls. The close audience shot submitted 30,494. Compact end view submitted 28,756. Build and all 12 tests passed. Next, inspect the module against the shared orchestration and lighting after integration, then improve distant seat and spectator shapes while retaining the performance margin.

## 11 · Doubles line at match distance

A disposable local composition of 8ff796e with architecture 48e0af8, lighting 75f517d, rendering ad3113a, broadcast fa3865e and sibling module snapshots passed release, parity (2,400 ticks, 24 events, three points, zero peak delta) and production browser entry probes. This local composition revealed dropouts in the 3 mm doubles stripe on oblique views.

The inlay now integrates the visible paint fraction over the pixel footprint in local metres before PBR lighting. The seven physical panels still meet at the collision plane. In the same local game with the change, the centre search band exceeded red 54/255 in 119 of 119 sampled rows on the 960 × 540 court view (previously 82) and 87 of 87 on 390 × 844 portrait (previously 54). Measurements used x = [440,520), y = [196,242) and [266,339) on court, x = [160,224), y = [358,397) and [431,479) on phone. These bands are approximate. The more selective 640 × 360 #stripe fixture projected the centreline and detected a local rise over 15 levels at all 63 sampled rows, recorded on canvas.dataset.stripe. All five #cuts comparisons retained zero differences over one level. Build and 12 tests passed. Next, inspect oblique net aliasing and exposure.

## 12 · Subpixel net

On #mesh at 640 × 360, the 205 cylinders in the weave produced false dark curves. A viewport-aware material now spreads thread coverage across a small footprint and compensates its opacity at distance. The post camera still resolves individual fibres. The underlying diameters, post and tape positions are unchanged.

In a 1280 × 720 Chromium capture of the compact fixture, sampled x = [500,620) and [660,780), y = [352,370). Spatial blue-channel standard deviation fell from 12.04 to 0.77 levels, mean 138.65 to 128.74. The compact net reads as uniform mesh at distance. Also inspected #net and the combined game at /?camera=court, with WASM HTTP 200 and no browser errors. #stripe stayed 63/63, all five #cuts matched and 12 unit tests and build passed. Next, inspect lower camera angles and the table structure against the second observed palette.

## Graphite 01 · Second court finish

The blue court was the sole venue, despite the second set of reference observations describing charcoal, orange-red edge trim and teal floors. Added an explicit venue option and a validated ?venue=graphite browser selector using the shared materials palette. Unknown input retains blue. The existing table boundaries and seven inlays are unchanged.

In the local game composition described in cycle 11, inspected broadside, three-quarter side, end and compact cameras. Broadside medians at 1280 × 720 changed from RGB (24,109,179) to (42,52,65) in x = [505,590), y = [400,420) and (54,63,73) to (54,97,102) on the floor in x = [95,290), y = [415,565). These are rendered samples only. The compact stripe fixture detected 63/63, typecheck and 13 tests passed. The V frame and blue lights still belong to the first design. Next, give graphite a dedicated crossed frame.

## Graphite 02 · Crossed frame

The initial graphite side view retained the enclosed V base. The shared transoms also stopped 27 mm short of the apron. Extended them into the rails, built four graphite blades staggered around two pivot pins with end caps and mounting blocks, and preserved all four foot contacts. Inspected the actual combined broadside frame and #side. The revised silhouette opens the floor beneath the lower rails.

14 tests and typecheck passed. The blade centres leave 6 mm nominal lateral clearance between 102 mm members. Broadside #cuts submitted 64,070 of 249,622 triangles, with zero channel differences above tolerance across five views. Next, replace the blue boundary and staircase accents retained by the second venue.

## Graphite 03 · Perimeter and sight lines

The side and main cameras still showed bright blue strips and the umpire covered portions of two signs. Added 112 thin red guides on the stair nosings, narrower 15 mm red rails, dark risers, neutral glass and seat variations, with clear space around the umpire on both courts. Browser inspection of the local game broadside and compact frames and #stand showed clear monograms on both sides of the scoring station. In a direct stand view the upper audience appeared faceted and dim.

Typecheck and 15 tests passed, including measured guide centres and count. #cuts submitted 64,718 of 249,262 triangles on the broadside and preserved all five frames within tolerance. Next, improve upper crowd shape and colour.

## Graphite 04 · Audience colour and silhouettes

Faceted heads and cool, dark shirts overwhelmed the distant seating. Replaced rear head polyhedra with closed cheek and brow rings, rounded jacket shoulders and smoothed hair highlights within the same full-scene triangle count. Graphite uses a separate deterministic wardrobe and warmer material multipliers. Inspected the combined game broadside, compact and #stand renders.

The 95th percentile of display luma in the broadside audience region x = [240,575), y = [0,139) rose from 28.1 to 71.2 on the 0–255 scale, keeping the upper section subordinate to the table lines. All five #cuts matched, total geometry remained 249,262 triangles, typecheck and 15 tests passed. Close gallery shots still reveal simple faces and some angular sleeve transitions. Next, improve the shoulder and elbow joins without adding triangles.

## Graphite 05 · Elbow joins

Close crowd views showed flat shoulder caps, separate elbow balls and squared-off sleeve transitions. Replaced the capped straight sleeves with domed tapered profiles that extend past each fixed pivot, removed the extra spheres and adjusted shoulder and wrist placement. Inspected applause and combined broadside. In the compact path, arms start further inside each torso. A manifold test checks all 30 edges on a limb and both end normals.

Typecheck and 16 tests passed. Total broadside geometry fell from 249,262 to 239,462 triangles, saving 9,800. Visible geometry fell from 64,978 to 62,478, all five #cuts comparisons matched, and #clap used 29,816 triangles. Faces still read as soft patches on the close camera. Next, spend part of the freed budget on facial contours.

## Graphite 06 · Faces at match distance

The previous close check showed featureless rear faces. Integrated shallow geometry for eyes, brows and lips on the front models and smaller eyes and lips on the compact models. Each vertex samples local skin depth at build time, so the existing neck poses and culling apply to all facial geometry. Inspected #rest and the combined compact view. These remain stylized foreground close-ups. At close range, some eyebrows look darker or less symmetric than intended.

Typecheck and 16 tests passed. #cuts matched across all five views, with 63,962 visible of 247,280 triangles on broadside and 38 calls. The close #rest view now uses 30,646 triangles. Next, soften the eyes and address repeated hairlines.

## Graphite 07 · Lighting normals and hairlines

The close view revealed overly dark facial bands. A new test exposed a 96-normal buffer for 121 vertices. Reallocated normals for the full profile before applying broad skin normals to shallow relief. Added deterministic variations in crown size, sweep and hairline. The suite now checks unit normals and complete colour coverage for both head meshes.

17 tests and typecheck passed. Inspected close and compact views and ran both palettes across five #cuts shots each with zero channel differences beyond one level. Graphite broadside submitted 63,962 triangles and blue 63,974. A hash-only fixture navigation had reused a previous pose, so repeated cycle 05 from its saved tree and cycle 07 with distinct query strings per view. The 1280 × 720 #rest versus #clap frames differed by more than eight levels on 11,776 and 11,714 pixels respectively. In the compact blue game, a dotted band remains just inside each end of the table. Next, isolate the cause in the combined renderer.

## Graphite 08 · Edge-on apron depth

In compact blue broadside, faint dark dots tracked the end rails across the playing field. Switched off each batch, then each face, in a disposable diagnostic view. Increasing the near plane and subdividing the long edges did not improve it. Removing either inner rail face eliminated its corresponding band. Applied a half-pixel depth-slope bias to the four apron rails only, retaining their geometry and shadow submission.

Combined game at 640 × 360, in 1,040 blue field samples adjacent to the rails, pixels below blue level 160 fell from 33 to zero. Inspected compact blue and graphite. Open #apron on a fresh page to compare the same areas with and without rails. Both colours yielded zero leaks beyond the two-level tolerance. All ten #cuts matched, typecheck and 17 arena tests passed. One additional draw call per view. Next, automate the browser checks against the shared app and prepare the venue selection documentation.

## Graphite 09 · Browser regression suite

The palette originally required materials in every isolated checkout. The build now uses the shared materials palette if installed, with the same fallback values on standalone branches. A new browser runner opens fresh documents for each camera check, rejects JS and GL errors, and optionally inspects the built game for the two court finishes. It keeps captures in memory.

### Use and verification

The host discovers `createModule(ctx)`. Load `/` for blue or `/?venue=graphite` for the charcoal table and red stairs. A host can also pass `createModule(ctx, { venue: 'graphite' })` at mount. Explicit options take precedence over the query. Invalid input returns blue. No physics or gameplay input changes.

On the integrated host, run `npm ci`, `npm run release`, `npm test -- tests/arena` and `node tests/arena/webgl.mjs --app`. This last check uses playwright-core and Chromium at `CHROME` or /usr/bin/chromium. Omit --app for the arena fixtures only. To inspect the alternate replay fixture, load `/tests/arena/?venue=graphite#side` and reload after changing the fragment.

Fresh local composition of cf14115 plus this arena passed 171 tests with one skip, native build, release and the desktop and phone entry checks. The static engine calibration had zero peak error over 2,400 ticks and no events. Chromium reported blue fractions 0.7886 and 0.0000 on a central 100 × 50 game sample across the two palettes. Each palette had 63/63 stripe samples, 0/1,040 rail leaks and five matching camera cuts. The branch-only build and 17 tests passed too. Inspected the game on cf14115 and the separate combined build with characters. Next, validate the full game after a director merge and improve courtside furnishings.

## Courtside 01 · Umpire focus

Close inspection of the mounted scoring desk showed that the older official's separate eye pieces conflicted with the new gallery relief. Removed those parts, kept the ears and hair attached to the head, and pivoted the group at the neck to follow ball position or face the server. The pose is recomputed from the bind transforms and the simulation clock, including on compact screens.

Fresh #desknear and #deskfar captures at the same tick showed the official looking to opposite ends with no duplicate eye geometry. The desk view submitted 40,708 triangles, down from 40,812. Inspected the local combined game and sampled five #cuts with zero differences over one level. Both audience tiers passed the deterministic pivot test. Typecheck and 18 tests passed. Next, develop a dedicated facial profile for the official in close coverage.

## Courtside 02 · Portrait

The shared spectator face left the official with a flat nose and indistinct eyes in the desk shot. Modelled an original separate head with cheek and bridge sections, shaped orbital sockets, irises, lips and a swept crown on one indexed mesh. Kept the original head dimensions and neck pivot, with no new draw call.

Inspected #desk and the turning view in Chromium. The detailed mesh brings the close view to 41,898 triangles at 37 calls. Graphite broadside used 65,048 triangles of 248,366. All five cuts matched. Typecheck and 18 tests passed including unit normals on the portrait. The empty desk front and a missing service indicator stand out in close coverage. Next, connect game counts and server state to the physical score display.

## Courtside 03 · Games and service

The desk showed points only. Extended its display with two small game counters, an inset bezel and a pair of recessed server indicators. All 44 light segments use a single batch. Updates touch only changed digits, handle seek, and extinguish the serve indicator at match end.

Inspected #desknear, #deskfar and the local broadside game. The median x of the yellow service indicator moved from 554 to 760.5 px in 1280 × 720 desk frames when service switched. Both showed 10–8 points and 2–1 games. The compact score format supports 0–99 points and 0–9 games, blanking larger values. All five #cuts matched. Typecheck and 19 tests passed including replay restoration and repeat-frame upload checks. Next, dress the bare top with equipment without hiding the hands.

## Courtside 04 · Equipment

The desk remained a blank rectangle beneath the official. Fitted an angled console between the hands with a two-colour key panel, switch housing and a two-stage microphone. The tablet is decorative, with gameplay state on the separate front display. The first rear camera occluded the tablet, so moved the #console inspection camera over the official's shoulder. The host camera is untouched.

Inspected #console, #desk and the combined game view. Tablet bounds fit within ±81 mm of the centre, and the capsule clears the court. Typecheck and 20 tests passed. Broadside moved to 43 calls and 65,616 visible triangles, full 248,934. All five #cuts matched. Next, add a point acknowledgement and consolidate the extra equipment batches.

## Courtside 05 · Point signal

The official stayed motionless on point calls. The match publisher identifies the winner in the point event. Added a timed shoulder and elbow signal with the corresponding hand, restoring the original pose before the next rally. A sampled right-wrist sweep came within about 9 mm of the original microphone stalk. Moved the base outward and routed the arm of the microphone ahead of the signal arc.

Inspected #point0 and #point1 and the combined game. Sampled both arms at 241 ticks, testing 25 points per stem segment and the microphone capsule centre. The smallest tested centreline clearance exceeded 140 mm, and joint separation and length error stayed below 0.001 mm. This is a sampled test, not a full collision proof. Both signals returned exactly to rest. Typecheck and 21 tests passed. All five #cuts matched at 65,646 visible of 248,964 triangles for graphite broadside. Next, consolidate equipment batches and synchronize the tablet with the front indicators.

## Courtside 06 · Tablet readout

The tablet still held decorative bars while the public display changed. Added four mirrored-layout point digits and service lamps facing the operator. Digits use the same masks and the same instanced draw as the front. Moved the microphone bend caps into the existing fabric batch, freeing a call.

Inspected #console and confirmed correct orientation at 10–8 from the opposite side. All 28 tablet segments and both lamps match the public display in tests, including server switches, match end and rewind. Typecheck and 21 tests passed. The broadside fell from 43 to 42 calls, with 65,934 visible triangles of 249,252, and all five #cuts matched. The limit on digits is unchanged. Next, exercise the latest integrated host, check end-to-end event delivery and audit the compact rendering budget.

## Courtside 07 · Winner alignment and game breaks

The umpire faced straight ahead throughout a point signal. The desk also held a serving side through the game interval. The same eased gesture now turns the head toward the winning side, and game and match breaks both blank the lamps on both displays.

Inspected both point angles, a game break at 6–11 and the 640×360 browser entry. At peak, each head matrix matched the corresponding server pose, and after release both matched each other. All 22 tests and five culling cuts passed. On the prior pass a keyboard serve in the combined browser game moved HUD and desk to 0–1, raised the correct arm and reset for service. The close view still shows extended fingers during the signal. Next, check the officiating convention and refine hand shape.

## Courtside 08 · Point signal geometry

The previous arm stopped short of horizontal with straight fingers. ITTF 2026 article 3.4.1.2.1 describes a closed hand, upright forearm and level upper arm. Added a thumb to each hand, curled fingers at the knuckles once clear of the desk and derived lift from each bind pose. Verified both poses visually in Chromium. The new peak position assertions pass to six decimal places and the joint and microphone checks still pass over 241 ticks per side.

Typecheck, 22 tests and five visibility comparisons passed. The graphite broadside now submits 65,974 triangles in 42 draws. On the combined game entry the table spanned about 403 of 1,280 pixels at rows 381–483 of 720, close to the supplied framing. Next, examine aisle and seat repetition in the live wide view and reduce hidden geometry before adding venue detail.

## Courtside 09 · Visibility during replay cuts

A new fist-level close-up after a wide cut produced 19,813 channel differences over one value between packed and full rendering. The 240 mm spectator motion allowance excluded the umpire's raised fingers after mounting at rest. Recorded the moving limb indices during setup and enlarged only their motion envelopes to 1.1 m. The rest of the audience keeps its previous bounds.

The six-cut graphite comparison, including the new close-up and a return to the broadside, now reports zero changed channels over one value. Inspected the raised hand in Chromium and both athletes at 640×360. Typecheck and 22 tests passed. A colour mask of the previous production build on main 0b0176b measured the blue field excluding its white rim at 297/960 px, rows 284–362 of 540. Both match the approximate supplied framing within one percentage point. Next, work on the architecture and shadow budget in that wide view.

## Stands 01 · Free the table's shadow budget

The first shadow probe counted four arena casters on blue and five on graphite, all boxes under one key light. Batched the deck, cross-members, legs and hardware as a single powder-coated frame. The apron retains its own depth bias and caster. No additional light or renderer override. The two transoms now use silver lacquer.

The new #shadow probe recorded two arena shadow submissions in both venues. Ordinary broadcast submissions went from 41 and 42 to 39 with unchanged triangle counts. Compared actual side views before and after, with zero changes below row 540 of 720 in either venue. Inspected the compact game and checked all six graphite camera cuts against the full draw. Typecheck and 22 tests passed. Next, replace box seating and spend fewer triangles underneath each seat.

## Stands 02 · Moulded seats

At #seats the empty chairs had disconnected box backs and square fronts. Replaced all 880 sets of three boxes with a continuous bucket profile and an open-ended tapered post embedded in the chair and riser. Added a vertex tint gradient into the crease. Updated the aisle test to measure the actual width of the new shells.

The graphite full draw dropped from 249,292 to 242,252 triangles, saving 7,040. The visible broadside dropped from 65,974 to 65,198 with no extra draw calls. Inspected the slanted back and raised lip at #seats and the 640×360 game. All six cuts matched, typecheck and 22 tests passed. Next, make the stair approaches read as navigable architecture in the broadcast view.

## Stands 03 · Accessible routes through the model

The old #aisle view showed stairs leading into a solid wall. The unrelated dark panels on that wall were only 1.71 m tall. Raised the overhead band and aligned eight paired doors with the eight stair flights. Added jambs, push bars, tinted vision panels and sign housings above the heads. The glass clearance test now distinguishes the panels beyond the top landing from the front guards.

Inspected #aisle and the compact entry. The steps now lead directly to a pair of doors with room above them. Verified each opening is centred on its lane, with a modelled height of 2.088 m. Typecheck, 23 tests and six cut comparisons passed. Graphite costs 243,020 triangles full or 65,594 broadside in 40 draws. Next, distinguish the eight banks with legible physical navigation signs.

## Stands 04 · Section identification

The new exits lacked direction cues and identical stairways were difficult to tell apart. Modelled custom raised stroke numbers on the first posts and chevrons on the rear housings. The physical signs share the venue colour and stay out of the play area.

In Chromium the #aisle view shows a clear 4 and an overhead chevron. At 640×360 the two front numbers 3 and 4 remain separate from the table and do not overlap the score panel. All eight signs align with their door pairs. Typecheck, 23 tests and six cuts passed. Graphite costs 244,028 triangles full and 65,834 in 41 broadside colour calls. Next, address the diamond-shaped eyes on spectators at the front of those sections.

## Stands 05 · Facial relief

The front-row #seats crop showed diamond wedges in place of eyes. Built an arched lid surface with an octagonal iris, finer brows and paired nose details into the existing indexed face geometry. Applied this only to the 245 close spectators. The distant and compact paths retain the simpler facial treatment.

Inspected the close view and actual 1280×720 game. Irises are now distinct at three-quarter angles. They still read as dark dots at close range and the clothing remains uniformly smooth. Typecheck and 23 tests passed with six matching cuts. The full graphite draw gained 3,430 triangles and is still 1,834 below the initial full cost. The visible broadside is 66,716 triangles in 41 calls. Next, break up the flat clothing with integrated collar and sleeve detail.

## Stands 06 · Crowd clothing

The jacket fronts remained featureless after the faces changed. Added four deterministic garment finishes with plackets, shoulder panels and bands. Pattern selection uses each instance's fixed seat position, preserving the same garment through visibility compaction. The shader is restricted to audience torsos.

Inspected the front row, aisle and compact game in Chromium. The full view has clothing variation with unchanged geometry and six matching camera cuts. Typecheck and 23 tests passed. The separate uniform for the umpire adds one colour draw, bringing the broadside back to 42. The yoke curves too far down the sides and the adjacent jackets in the front probe repeat. Next, correct the contour and vary the phase of the clothing pattern.

## Stands 07 · Clothing variation

The collar shading curved away from the neck and repeated jacket patterns clustered along the seat pitch. Reoriented the neckline, narrowed plackets, added a shoulder seam and mixed the position components before selecting from four cuts. The material still works with the same visibility buffers.

A CPU approximation over 540 seat pairs separated by 550 ± 18 mm horizontally and under 110 mm vertically counted 217 identical neighbouring styles before and 145 after. Approximate cut counts now range from 176 to 192 of 728. This is a distribution diagnostic, not a GPU precision guarantee. Inspected the front-row and 640×360 views. Typecheck, 23 tests and six camera cut checks passed without increasing geometry or draw count. Next, verify both venues through the latest production host and measure the default camera envelope.

## Floor 01 · Furniture contact

In #deskfeet and #towels the cabinets stopped sharply at the floor with no shadow cue. Added separable occlusion falloff under the scoring panel, its two shoes and the two opposite towel stations. The shading is a deterministic part of the floor material. No new light or shadow draw.

In the 1280×720 graphite probe a fixed patch at x570–714 y510–524 by the desk went from mean grey 90.9 to 77.9. At x956–1029 y415–433 by a towel box it went from 84.9 to 69.7. Inspected the desk and compact game in Chromium, tested that the opposite edge remains clear, and matched all six camera cuts. Typecheck and 23 tests passed. Next, replace the uneven vinyl strip spacing with continuous five-roll welds.

## Floor 02 · Five continuous rolls

The old material offset its four dye transitions by half a roll from the nearest weld. Built five 1.68 m lanes centred across the court with four subdued welds. An overhead #mat render exposed 393 pixels below 70 grey where highlighted map samples wrapped to zero. Clamped the linear intensity and added a test spanning the full width of the vinyl.

The same 1280×720 probe now has zero pixels below 70 and a minimum of 90. All four seams pass averaged column tests. Inspected the 640×360 entry without dotted lines, matched six camera cuts, and passed typecheck and 23 tests. Next, lay a restrained original event mark into the foreground roll without changing floor height or friction.

## Floor 03 · Event mark

The wide and portrait entries had a bare foreground. Applied one original monochrome split-stripe RMT mark to the physical floor material. Its envelope is 1.76 × 0.54 m beside the table, below the 2.5 m² side limit of ITTF 3.2.5.5. The table, ground plane, friction, player positions and collision shapes are unchanged.

At 640×360 the mark sits near x252–385 under the table, clear of the HUD. Verified full 1280×720 and portrait 390×844 browser entries. Typecheck, 24 tests and six camera cuts passed. No extra geometry or draw. The mark is softer than the board type at 1280×720, with the R stem taking about five pixels to reach its interior grey value. Next, separate ink sampling density from the floor grain.

## Floor 04 · Print resolution

The R stem blurred through the low-density floor map. Added a local 256 × 96 single-channel ink mask generated from the same strokes. Its base level costs 24 KiB plus mipmaps, sampled in the existing material. A clear border avoids a repeated edge and the material disposes the mask.

At y642, x600–610 on the 1280×720 graphite game, the R edge included three samples strictly between 74 and 95 grey. It now has two. Inspected that view and the compact entry. No geometry change, all six cuts matched and 25 tests passed with typecheck. Next, introduce a modest change in vinyl roughness in the two footwork lanes.

## Floor 05 · Worn vinyl response

The #footwork camera showed a uniform specular response from the player line to the perimeter. Added two gradual wear envelopes centred 2.25 m from the net. Reused the opaque map's fourth channel for roughness instead of allocating a further texture and restored surface opacity before lighting.

Inspected the stationary #footwork view and game entry. In that stationary fixture, 120,624 pixels changed by at most two grey levels, keeping the highlight understated. Verified roughness between 0.55 and 0.67, both worn regions, 26 tests, typecheck and six matching cuts. The low sixteen bits used for grain can repeat every 128 rows. Next, remove the periodicity and measure startup cost.

## Floor 06 · Repetition and sampling cost

The fourth channel repeated nearly exactly after 128 rows. Of 76,800 pairs offset by that distance in the first 150 rows, 76,414 had equal roughness bytes. Mixed both halves of each seeded sample before quantisation and restricted the ink rasterizer to each stroke's padded extent.

The repeat count fell to 1,092 of 76,800. Inspected #footwork and the compact game, including the mark. Typecheck and 26 tests passed, with no differences in six cut comparisons. Warm local median construction measured 18.6 ms before and 21.0 then 15.6 ms after, so there is no reliable timing gain established. Next, remove the two redundant colour channels from the full-size floor texture and verify its material response in WebGL.

## Floor 07 · Reduce texture memory

Three identical colour channels stored the same grayscale value. Packed the original R, G, B and roughness data into RG8 as neutral dye and roughness. The floor material reconstructs the tinted colour and roughness before the existing lighting pass. Its base map allocation fell from 2 MiB to 1 MiB, and the filtered print remains 24 KiB.

Inspected the compact game and stationary #footwork probe. On that 1280×720 stationary camera the RG implementation is byte-identical across all 2,764,800 RGB components. Six cuts matched, typecheck and 26 tests passed. The game itself has moving athletes and is not used for an exact pixel comparison. Next, validate the packed floor and print in the production entry and after a renderer context loss.

## Floor 08 · Integrated material checks

The map-only tests could pass even with a missing or reversed shader print. Added #ink to the Chromium suite. It projects eleven sample rows through each of the three slashes and each upright of the RMT letters. A 3×3 pixel mean at each location must be over eight RGB levels darker on average than the flanking surface.

The worst of 66 contrasts was 8.22 on blue and 13.43 on graphite. Inspected the two overhead views and the compact game. The previous production build on 0b0176b also passed 404 tests with two skipped, release, both built entry checks and both camera suites. The 640×360 → 360×640 context-loss test restored at tick 352 and resumed at 560, with the original mark present. Typecheck and 26 arena tests pass. Next, check this full suite after the next shared integration and study the net posts at replay distance.

## Net hardware 01 · Floating lower collar

A new #post probe exposed a visible 4 mm air gap beneath each cantilever. The collar also extended 4.5 mm beyond the shaft's outer limit. Repositioned both collars inward, extended them into the lower face and set the end caps flush to the nominal height. Reduced shaft diameter by 0.4 mm where it enters the cap to prevent coplanar glints.

Inspected #post before and after, plus the compact entry. Both collars now overlap by 1 mm, and the arms and end caps reach the 152.5 mm side overhang without exceeding it. Typecheck, 26 tests and six visibility comparisons passed. Dedicated part labels cost two additional submissions, bringing the graphite broadside to 44. Next, batch those pieces and build visible jaws and a grip for the plain adjuster.

## Net hardware 02 · Adjuster grip and batching

In the first underslung #knob shot the entire adjuster was an unfeatured blue cylinder. Modelled ten tangential ribs per thumbwheel, a recessed two-piece boss, a sliding steel bar and two captive ends. Returned the cantilevers and collars to the existing finish batches and retained the measured overhang and attachment tests.

Inspected #knob and the 640×360 browser game. Graphite broadside returned from 44 to 42 colour submissions with 248,338 total triangles and 67,596 visible. All six cut comparisons and 26 tests passed with typecheck. The shaft still reads as an unthreaded rod. Next, model the exposed screw thread without exceeding the geometry limit.

## Net hardware 03 · Thread geometry

The #knob view still had a plain rod running through the lower jaw. Swept two flanks over fourteen turns of a 1.6 mm pitch helix and duplicated crest vertices to preserve the ridge normal. The root radius lies inside the existing shaft. The game does not simulate fastener torque.

Inspected #knob and the compact game. The profile is visible from below, and its complexity is wasted at match distance. Both threads together add 1,120 triangles. Typecheck, 27 tests and all six camera comparisons passed at 249,458 full graphite triangles. Next, omit the thread draw when its pitch projects to less than a pixel, including at smaller viewports.

## Net hardware 04 · Camera-dependent fasteners

The new threads cost a submission even when the pitch was far below a pixel. Before each draw, project a single turn in the current camera and viewport. Omit the two helices when neither is resolved at one pixel. Leave the smooth cores present and restore the instance count after each pass.

Measured the thread contribution by toggling only that batch in a close → broadcast → close WebGL sequence. It was one draw and 1,120 triangles, then zero of each, then one and 1,120. Inspected the returned close-up and compact game. Graphite broadside returned to 42 submissions. Typecheck, 27 tests and all six visibility comparisons passed. Next, model the binding rolled over its top cable and check the upper surface against the collision height.

## Net hardware 05 · Tensioned binding

The post close-up showed an unshaped white rectangular tape. Replaced it with a 23-station swept section. The material now wraps over a rounded crown and tapers down to the two-sided hem, with end caps normal-separated from the length of fabric. The highest point remains at 0.9125 m.

Inspected the new #tape view at roughly 10 cm from the cloth, and the compact entry. Height measures 15 mm and maximum thickness 3.18 mm. Typecheck, 27 tests and all six cuts passed. The broadside adds 80 triangles and remains at 42 calls. The post's dark sleeve protrudes through the crown in the close-up and the surface still reads as plastic. Next, tuck in the sleeve and finish both seam rows.

## Net hardware 06 · Cloth finish

The crown showed a sliver of dark post sleeve and the cloth lacked surface relief at replay distance. Tucked the sleeve under the tape, added two 2.5 mm lockstitch rows and a fine weave, fading the two details independently with screen footprint.

Inspected the stitched #tape close-up and 640×360 graphite game. The tape meets the post cleanly and the stitches disappear at broadcast distance. Typecheck and 27 tests passed with identical pixels on six camera cuts. Graphite broadside submitted 67,676 of 248,418 triangles in 42 draws. Next, validate the integrated scene against the current main cameras and profile spectator geometry.

## Spectator silhouettes 01 · Bent knee

The first-row inspection exposed long spikes where each shin crossed the thigh. A geometry profile found 492 legs costing 29,520 triangles. Replaced the stacked cross sections with a watertight bent sweep, rotating the sections around the knee. Both seated officials and spectators use the same stock.

Inspected #rest, #seats and the compact game after the change. The knees follow the lap with a continuous surface. Tested the sole, knee normals and closed edges. Typecheck and 28 tests passed. Six graphite cuts had zero changed pixels against uncropped rendering. Broadside fell from 67,676 to 65,856 triangles, full from 248,418 to 241,530. The compact point close-up still shows angular heads and bare open forearms. Next, repair the open wrists and attach hands in the compact gallery.

## Spectator silhouettes 02 · Gallery forearms

The post-point compact view showed open cylinders ending abruptly at spectators’ wrists. Swapped the tubes for tapered forearms with a narrow wrist and a turned palm end. Varied the hand separation and position deterministically. Added #gallery to inspect the compact construction close to the front seats.

The initial trial exceeded the 250,000 full geometry ceiling by 390 triangles. Capping the hidden elbow with a single triangle restored the margin. The graphite camera fixture submitted 66,652 broadside and 247,326 uncropped, excluding unresolved fastener turns. Inspected #gallery and the 640×360 game. Typecheck, 29 tests and six cuts passed. The angular sleeve joins and pointed skulls remain conspicuous. Next, recover the triangles spent on the back of each front face, then model the compact sleeve joins.

## Spectator silhouettes 03 · Hidden face topology

At 202 triangles per detailed face, the three rings shaping the eyes and lips continued behind both ears into the hair. Removed their hidden segments while preserving the central face and reconstructed the indices without degenerate triangles.

Inspected the detailed #seats view and the 1280×720 graphite game. The visible brows, mouth and iris relief are retained. New checks require at most 172 triangles and every vertex referenced, in addition to unit normals. Typecheck, 29 tests and all six graphite cuts passed. Full geometry reduced by 7,350 triangles and broadside from 66,652 to 64,762. Next, use that margin for shaped sleeves in the gallery silhouettes.

## Spectator silhouettes 04 · Rotated sleeve joints

The #gallery inspection showed forearms attached to wide rectangular chests with no upper-arm silhouette. Narrowed each jacket and integrated two tapered sleeves into its existing instanced batch. Computed the elbow in the same scaled, rotated garment coordinates as its cuff. The first pass had spikes towards the aisle. Turned the outer point towards the torso and reduced the cuff angle.

Inspected the compact gallery and 640×360 app before and after the rotation. The new clearance test requires all 1,456 elbow centres to meet the corresponding cuff within 0.01 mm. Typecheck, 30 tests and six cuts passed with 65,962 triangles in 42 broadside draws. The post-point spectators’ hair and jaw meet at jagged angles. Next, shape a cap around their heads without another instance batch.

## Spectator silhouettes 05 · Hairlines

Compact spectators had faceted ovals for hair. Replaced the ovals and higher-resolution stock with a 24-triangle scalp shaped at the brow, parting and nape. The first taper resembled a helmet and a narrower attempt exposed skin through the temples. Further inset the upper skull and matched the temple widths to the contour. Explicitly map each detailed head to its new index in the hair batch.

Inspected #seats, #gallery and the 640×360 game. The test checks exactly 245 moving hair matrices among 728 and an unchanged distant spectator after seeking. Typecheck, 30 tests and six cuts passed. Graphite broadside dropped to 64,860 triangles in 42 draws. Compact jaws still have a pointed profile with a narrow contact at the neckline. Next, reshape the mobile face including its neck and check close point shots.

## Spectator silhouettes 06 · Compact faces

At point distance the compact spectators had needle-shaped chins and hollow spaces above their collars. Built a continuous mesh moving from the collar through the jaw and nose to the forehead. Added local-space filtered skin shading for eyelids, brows, the underside of the nose and the lips. The original detailed face keeps its individual sculpted features.

Checked 728 neck ring heights against their own jackets and every upper brow against its hairline. Inspected #gallery, compact entry and the post-point shot. A focused 135 ms Space press scored 0–1, the HUD switched to Player 2 and the camera returned to serve with no logged exceptions. Typecheck, 31 tests and six cuts passed. Graphite broadside used 65,612 triangles and 42 colour draws. A Chromium sweep of 18 batches of 200 moving-camera frame and LOD update pairs gave median batch means of 152 µs desktop and 62 µs compact on this software test host, excluding rendering. Spectators in the compact shot stayed still during the celebration. Next, animate selected compact palms from the same point events.

## Spectator silhouettes 07 · Compact audience reaction

The compact point close-up had no moving spectators. Extended point, game and match applause to the gallery. Rotate the complete forearm about its own cuff using the spectator’s event timing. The joined hand needs no second matrix. Rally resumption or a backwards seek cancels a future event.

Inspected #galleryClap against #gallery at the same camera, plus a live keyboard point at 640×360 and return to serve. The two synthetic gallery poses differed at 28,617 pixels. Tests require over 250 moving compact arms at the sample, sub-0.01 mm elbow drift, no writes in a repeated 24 Hz step, bit-exact rewind and replay. Typecheck, 32 tests and six graphite cuts passed. The gallery stayed at 22 calls and 22,665 triangles. Next, run full integrated validation and audit CPU work in the moving camera’s visible instance selection.

## Arena visibility 01 · Cluster rejection

The moving camera tested every instance in each large seating and audience batch. Bound consecutive groups of eight in their original order. If a group is outside the frustum, skip its inner loop. The existing exact sphere test handles all surviving instances, including mixed rows and corners.

The first broadside update went from 8,334 individual sphere checks to 5,404 including whole groups. A static repeat adds none. Inspected compact entry and six graphite reference cuts, each matching the uncropped render within one channel level. Typecheck and 33 tests passed. For three browser runs of 18×200 moving updates, the median of each run’s middle batch means was 88.5 → 88 µs desktop and 56 → 53 µs compact. This is noisy and excludes rendering. The measurable win was fewer tests. Next, remove the 24 cm animation allowance from static parts.

## Arena visibility 02 · Static margins

The same 24 cm safety radius covered chairs, glazing and concrete as well as articulated spectators. The pose writers now register their own moving indices. Fixed instances retain a 0.1 mm float precision margin. Officials keep their previous larger signal allowance. Added six new compact camera comparisons with an active applause shot and separate desktop and compact broadside budgets.

Inspected compact entry and the 640×360 gallery cut fixture. Unchanged graphite unculled work, with broadside falling from 65,612 to 60,275 triangles and end view from 52,254 to 47,318. The compact broadside used 39,470 triangles in 40 calls. Typecheck, 33 tests and twelve full-to-visible comparisons passed within the existing one-level tolerance. Next, derive safe group motion bounds from the actual elbow and neck rotations.

## Arena visibility 03 · Pose bounds

The moving parts all carried the same safety radius, despite very different distances from each elbow and neck. Bound the displacement of each sphere centre by the chord of the complete permitted sweep. Include the clamped tracking box and idle amplitudes at both extremes because a first frame can occur mid-replay.

Inspected the compact app and twelve camera comparisons, including applause and the umpire’s fist. No channel exceeded the one-level tolerance. The graphite broadside dropped from 60,275 to 59,815 triangles, end from 47,318 to 46,422 and compact broadside from 39,470 to 39,406. Typecheck and 33 tests passed. Next, measure matrix uploads of inactive instances interleaved with moving audience members.

## Arena visibility 04 · Matrix uploads

Every gaze tick marked the complete visible prefix of shared batches for upload, including idle spectator hands and the official’s stationary fingers. Test only the potentially moving entries when visibility is unchanged, elide equal matrices and upload the single interval spanning the remaining changes. Preserve an earlier interval if another camera update precedes the actual GL upload. A failing range test exposed interleaved ears and fingers, so the two ear matrices now sit together.

Measured the matrix ranges requested by 120 fixed-camera rally updates and 120 subsequent point updates at four ticks per frame in Chromium. Rally 1,238,784 → 761,088 bytes, point 3,041,984 → 1,861,376. Across both sequences there were 624 requested intervals versus 630. These are Three.js ranges before driver transfer. A gaze-only ear refresh takes 32 floats. Inspected the award close-up and compact game. Typecheck, 34 tests and twelve camera comparisons passed. Next, measure the cost of interleaving stationary and animated arms within the requested interval.

## Arena visibility 05 · Dense motion intervals

Even with range detection, stationary sleeves sat between waving and clapping neighbours. Partition opaque large-batch render indices into contiguous stationary and articulated runs. Preserve order within each run and leave all source pose indices and independent instance colours intact.

Measured the same 120+120 fixed-camera update sequence. Rally 761,088 → 549,120 bytes requested, point 1,861,376 → 801,344. The interval count stayed at 624 and the combined reduction versus the original 4,280,768 bytes was 68.5%. Inspected compact entry. All 12 graphite comparisons matched within one channel level, with unchanged triangle counts, 34 tests and typecheck passing. Next, verify the actual WebGL submission sizes and the no-change pause case.

## Arena visibility 06 · Browser transfer guard

The previous measurements counted requested Three.js ranges. Added a browser fixture that intercepts the isolated context’s bufferSubData calls only after initial allocation and counts only instance matrix arrays. A finally block restores the original function. The test also rejects unnecessary traffic on held frames.

Inspected 640×360 blue and graphite games, both upload probes and the blue camera comparisons. In both presets the API received 192 bytes over two calls on the gaze-only step, 11,136 over three during tracking, 17,984 over six on celebration and zero on both held frames. This measures API submissions, not device bandwidth or hardware GPU time. Typecheck, 34 tests and twelve blue comparisons passed. Next, run both full WebGL sequences against the integrated release and investigate the official’s angular fingers in close-up.

## Point gesture 01 · Hand geometry

In #hands and #knuckles, the palm and fingers were scaled spectator primitives with a visibly faceted silhouette. Built closed, tapered geometry for the official and moved both hands into a shared dynamic batch with bounds covering a raised gesture. Folded the seat pedestal into a triangular rather than rectangular section, saving 1,760 triangles to cover the additional detail.

Inspected #hands, #knuckles and the compact app. Graphite broadside used 59,803 triangles, uncropped 247,183, and one extra colour call (43). The new independent hand buffer increases the celebration upload allowance from six to seven calls, still 17,984 bytes at the measured frame within the same 20 KiB budget. Gaze and held frames are unchanged. Typecheck, 35 tests and six comparisons passed. The fingers still move as one rigid shape. Next, build proximal, middle and tip joints with independent lengths.

## Point gesture 02 · Finger chains

The raised-hand view still had four straight fingers turning at a shared angle. Built three sections per finger in different lengths. Propagate the three hinge transforms along each chain with overlap across the joints. The forearm remains driven by the original shoulder and elbow action.

Inspected #hands, #knuckles and 640×360 entry. The fingers now wrap inside the fist, but the thumb disappears behind them. A new test checks both hands over all 241 ticks of lift and return and requires adjoining centres within 0.01 mm. Typecheck, 36 tests and six comparisons passed. The celebration upload measured 19,008 bytes in seven calls, with zero on pause. Next, bring the thumb across the curled fingers and reframe #hands to include its longer fingertips.

## Point gesture 03 · Thumb opposition

The first curled pose kept a single rigid thumb hidden behind the palm. Split the thumb into two linked sections. The base flexes as the fingers close, then an opposing turn across the index and middle fingers is mirrored on the other hand. Reframed the tabletop view to include every fingertip.

Inspected #hands, #knuckles and the compact game. Extended the joint-centre sweep to both thumbs. Typecheck, 36 tests and six comparisons passed. The applause frame sent 19,136 bytes over seven matrix updates. The resting thumb is close to the console and the heel of the hand looks embedded in the panel. Next, sweep all hand vertices over both scoring gestures and correct the contact clearance.

## Point gesture 04 · Surface clearance

Sweeping all vertices of both hands for 241 ticks per side detected a 1.66 mm desk penetration. The thumb also overlapped the tablet’s lateral footprint by 4.82 mm. Shifted the palms, fingertips and thumbs 7 mm outwards and raised the palm centres 2 mm.

Inspected #hands and the compact game. The full sweep now reports 0.34 mm minimum desk clearance and 2.18 mm lateral clearance to the tablet, without changing the underlying arm lengths. Typecheck, 37 tests and twelve full-to-visible comparisons passed. The joints and fingertips still share an unbroken material. Next, add filtered nail and crease detail at hand scale.

## Point gesture 05 · Nail and crease detail

The fingertip ends read as bare tubes. Added local nail, cuticle and fold shading with filtered edges and a separate nail roughness response across the moving finger pieces. Inspected #hands, #knuckles and the compact game. Nails catch highlights at rest and on the thumb across the fist. The palm is still faceted at macro zoom.

Typecheck, 37 arena tests and 12 visible-to-full comparisons passed. Graphite broadcast used 60,667 of 248,047 triangles in 43 colour calls. The signal uploaded 19,136 bytes in seven matrix writes. Next, inspect updated main lighting and measure the complete entry point.

## Broadcast audience 01 · First-row visibility

On main 956c56e, the front rows sank into the dark rail in the actual game. Added gentler low-tier falloff for skin and cloth under cool lighting and reduced the glazed rail tint. The palette is constructed once with the same stable seat seed.

At 1280×720 inspected the blue game, the 640×360 game, #seats and #gallery. In x=340–949 and y=55–97, luma standard deviation went from 9.4 to 15.7 with p90 from 31 to 39. The y=320–480 region stayed at 30.4. Typecheck and 37 tests passed. The gallery silhouettes still hold the same arm poses. Next, vary their seated posture.

## Broadcast audience 02 · Seated posture

Every compact spectator held their wrists level. A bind-pose scan found 491 compact arm vectors outside our 225–335 mm design interval, ranging from 145 to 365 mm. Added folded arms, single wrists across the lap and independently offset resting palms. Clamp reach from the transformed cuff, retaining the applause hinges.

Inspected #gallery and the compact game. 234 of 728 paired wrists now differ by more than 40 mm in elevation. Both detail modes measure 226–334 mm and all cuff positions remain attached. Typecheck, 39 tests and six compact comparisons passed. Compact heads still face forward during play. Next, carry neck tracking to the lower compact rows.

## Broadcast audience 03 · Compact neck motion

Small displays had no tracking heads. Registered compact lower-row head and matching hair indices with the same neck pivot and motion bounds as the desktop gaze, leaving the five upper rows still. The same compact head and hair buffers survive a camera cut.

Inspected the 640×360 graphite game and #galleryLeft / #galleryRight. 152 of 728 heads moved. 27,245 fixture pixels changed by over one level in at least one channel with none in the first 200 rows. The WebGL probe measured 4,736 tracking bytes and zero held bytes. Six comparisons matched, typecheck and 40 tests passed. A repeated tick with a changed target still kept all previous poses. Next, handle in-step seeks.

## Broadcast audience 04 · Replay seeks

At a fixed tick of 324, switching the target from +1.7 to −1.7 metres moved zero heads in either mode. Cached gaze now distinguishes forward playback inside a 24 Hz sample from a rewind, a corrected target or a phase change. Added a second actual WebGL matrix-transfer guard for compact gameplay.

Inspected #left and the blue game. The same correction turned 152 compact heads and 245 desktop heads. Repeating identical input left both held and paused uploads at zero. Browser measurements were 4,736 B / 11,136 B tracking and 12,544 B / 19,136 B during the point pose. Twelve comparisons, typecheck and 42 tests passed. The gallery shirts read as rigid cones in the reverse angle. Next, refine the shoulder and garment shapes.

## Broadcast audience 05 · Garment profile

The chest came to a point, distorting the shoulder line and hem. Phased the six-point torso rings by half a segment to carry the cloth across the chest, lifted the hem above the lap and sloped both shoulder seams. The cuff centres stay attached to the animated elbows.

Inspected the graphite game and #gallery. The front panel spans 41.1% of the local shirt width parameter at chest level. Geometry still uses 40 triangles per jacket. Full-to-visible comparisons matched in twelve views with 60,667 and 40,274 triangles at broadcast size. Typecheck and 43 tests passed. The new front panels show large unbroken areas. Next, vary collar construction and cloth folds.

## Broadcast audience 06 · Cloth detail

The new front panel made the four unbroken shirt finishes conspicuous. Expanded them to six cuts with curved and V collars, plackets, shoulder panels, side bands, seat-compression folds and diagonal arm tension. The creases fade with projected size and the same seat keeps its cut through camera changes.

Inspected #gallery and the compact graphite game. Both modes retained the previous broadside cost of 60,667 / 40,274 triangles, with 43 tests and twelve cuts passing. The inspection found dotted collar trim in the closer view. Next, address the interpolated garment style and collar filtering.

## Broadcast audience 07 · Collar stability

At an oblique angle, equality tests against an interpolated cut number changed within single triangles. Rounded the interpolated style back to its integral value, filtered neckline trim along its own slope and softened the compression creases.

Inspected #gallery and the graphite game again. Across four 41×24 patches starting at (819,249), (285,235), (1133,477) and (352,543), interior pixels differing from the 3×3 luma median by over 9 fell from 108 to 8. Typecheck, 43 tests and twelve cut comparisons passed. Next, improve the continuity of the backboard LEDs in the main camera.

## Court boards 01 · Small-screen ribbon

In the 640×360 graphite game the thin red perimeter changed apparent brightness along the same span. Added a 30 mm backing lens behind the 15 mm emitter. Both use the existing shared display material. Added #board and #rail cameras for inspection.

Inspected the compact game and both fixture views. In a 579-column sample excluding the desk, peak red-minus-blue per column exceeded 80 in 60.3% of columns before and 100% after. Minimum increased from 73 to 95, standard deviation fell from 23.59 to 14.75. Typecheck and 43 tests passed. The close view showed overlapping strokes and broken corners in MIZ. Next, model the word outlines.

## Court boards 02 · Channel letters

The M and Z had protruding joints, and short box ends were visible across the letter faces. Authored seven cap outlines with a punched counter in the R and extruded them 16 mm from behind the boards. Register whole-word batches with the camera visibility banks to avoid drawing all 22 signs in every shot.

Inspected #word, #board and the graphite game. M and Z now meet both cap and baseline without protrusions. The R counter is open. The blue unculled venue with threads fell to 248,783 triangles. Graphite broadside cost 60,739 triangles in 45 colour calls, two more batches. All twelve cut comparisons, 43 tests and typecheck passed. RUYE still nearly touches the split mark and the faces look solid at close range. Next, open the spacing and shape the LED response.

## Court boards 03 · LED lenses

Opaque flat fills lacked detail in #word and the split mark approached the R. Anchored the 6 mm lens grid to world metres, filtered to an average output as the dots shrink, and adjusted mark spacing. Added geometry tests for all 22 channel signs against panel, desk and mounting dimensions.

In #word the clear interval between the split mark and R increased from 37 to 83 pixels. Luma deviation in a 12×71 patch inside the U rose from 0 to 43.8. In the 640×360 graphite game the lettering reads continuously. Typecheck, 44 tests and six comparisons passed. #rail exposed dots wrapping onto metal sides. Next, separate sidewall and front optics and carry the lens finish to the split emblem.

## Court boards 04 · Light leakage

The top and side faces in #rail carried wrapped dots, while the split emblem and rules retained the flat fill. Used the local face normal to mask the emission, with matte returns and one shared filtered optical face for words, split bars and rules. Included the two smaller light batches in camera culling.

Inspected #rail, #word and the 640×360 graphite game. The 792-pixel sidewall sample of the I went from luma deviation 23.89 to 0. The emblem interior changed from 0 to 36.23. Broadside held 60,739 triangles in 46 colour calls. Typecheck, 44 tests and twelve comparisons passed. The table still has an older disconnected stroke treatment, floating about 0.96 mm from the apron. Next, seat the emblems on the apron.

## Court boards 05 · Apron identity

The old 1.088 mm strokes were floating 0.956 mm in front of the apron. Reused the new outlines in a non-emitting 1.2 mm relief, with 0.1 mm of backing embedded in both end and side rails. Rebased the plate transforms on the actual outer apron faces.

Inspected #badge and the compact game. Six placement tests measure a 1.1 mm projection with no interference at the deck. The apron-edge probe passed 1,040 samples, typecheck, 45 tests and twelve comparisons passed. Graphite broadside fell to 60,523 triangles but the portrait camera now submits 43,956 because all six badges share bounds. Next, cull hidden plate work.

## Court boards 06 · Off-camera relief

The six high-detail emblems shared one bounding sphere, submitting every letter even in an official close-up. Included them in the camera visibility banks. The mounting test now checks the zero-to-six transition between portrait and broadcast.

Inspected the desk camera and the compact game. The desktop portrait fell from 43,956 to 42,228 triangles, compact from 32,825 to 31,097. The broadside still draws all six. Typecheck, 46 tests and twelve camera comparisons passed. The ribbon check so far covers one game framing. Next, sample the light under a lateral camera move.

## Court boards 07 · Camera motion

Three lateral camera offsets exposed partial dropout on the graphite emitter. 573 of 576 projected samples exceeded the red/blue contrast threshold of 80 in the 640×360 fixture. Increased the recessed backing lens from 30 to 33 mm and adjusted its tint, retaining the original 15 mm emitter. Added both palettes to the WebGL checks.

Inspected #ribbon and both compact games. All 576 samples in each colour now exceed 80, with minima 99 graphite and 147 blue. Typecheck and 46 tests passed. The fixture cameras are deterministic and separate from the live camera. Next, validate multi-venue gameplay on the updated production build.

## Court boards 08 · Full runner

Individual browser probes recorded the compact uploads correctly, but the release runner attempted to read the compact sample under its camera name while the fixture had written the desktop key. Publish under the selected probe key and name any missing measurements explicitly.

The original release presented both game sizes with 869 tests passing and 10 skipped, zero parity delta in 2,400 frames and 29 events. The corrected runner read blue compact tracking at 4,736 B and celebration at 12,544 B, followed by 576 visible ribbon samples. Next, inspect the original official portrait and verify both palettes again before submission.

## Official portrait 01 · Facial contours

The frontal fixture showed two flat ovals for the mouth, a pointed chin and isolated nostrils. Rounded the mandibular profile, blended the nose into the cheeks and formed a six-row roll from the upper lip to the recessed mouth line and lower lip.

Inspected #face and the compact match. The new mouth uses 140 connected triangles in place of 20, leaving the entire blue arena at 248,687 triangles with the threaded posts. Typecheck and 46 tests passed. The eyes still have plain polygonal outlines and no lids. Next, form the orbital contours.

## Official portrait 02 · Orbital contours

The official looked forward through two flat unframed white polygons. Added arched upper and lower lids, a scleral surface and a tapered brow above each socket, with iris, pupil and catchlight relief.

Inspected #face and #profile. The socket contours remain legible in profile but the independent pupil and iris discs intersect at the scleral ridge and the upper lid stays raised. The eye work adds 400 triangles, to 249,087 for blue with threads. Typecheck, 46 tests and compact game presentation passed. Next, eliminate the intersecting relief and fit the upper lid.

## Official portrait 03 · Corneal relief

The three independent discs surfaced through each other. Replaced the iris and pupil with a shared four-ring convex cap and lowered the upper lid. The first build had reversed winding around the pupil, visible as a pinhole in the frontal browser view. Reversed the ring traversal and added a regression for the outward normals of both 49-vertex caps.

Inspected #face and the compact game. Both irises now show a dark rim, warm middle, dark centre and upper highlight. The blue venue uses 249,215 triangles. Typecheck and 47 tests passed. The eyes never close. Next, make a blink seekable without uploading the entire head.

## Official portrait 04 · Eyelid movement

The gaze stayed open throughout the match. Gave both lid strips an authored closing displacement, with separate upper-lid travel and corneal clearance. One per-venue uniform follows a repeatable asymmetric sequence from the presentation tick. No random sampling or updates to the position buffer.

Inspected #blink, #face and the compact game. The closed pose covered both catchlights. Typecheck and 48 tests passed including close, hold, reopen and rewind. The upload probes reported 11,136 / 4,736 B tracking with no held writes. The hair still ends in an uneven 1 mm open ring. Next, round the crown and add direction to the hair finish.

## Official portrait 05 · Crown silhouette

A steep final ring terminated in an uneven open hole. Replaced that taper with a wider last two rings, a closed fan and a directional hair response that fades when undersampled. Added 90 triangles without another draw.

Inspected #face and the compact game. Blue with threads is at 249,305 triangles. Graphite broadside used 61,261 in 47 calls. Typecheck, 48 tests and twelve comparisons passed. The large-scale glint forms parallel bands in the fixed portrait. Next, break their repetition and reduce the contrast.

## Official portrait 06 · Scalp lighting

The filtered sweep still produced regular bands under oblique lighting. Introduced a second direction field and separate fine and coarse oscillations with a weaker roughness change, anchored to the moving head.

Inspected #face and compact graphite. In the 177×74 crop at (548,118), the standard deviation of the residual after a 6-pixel Gaussian fell from 4.41 to 1.69 levels. Typecheck and 48 tests passed. The collar above the tie still reads as a rectangular block in #uniform. Next, model shirt, lapels and tie against the jacket.

## Official portrait 07 · Jacket construction

The official used a spectator shirt and six rectangular trims. Built one 18-sample seated jacket profile with a shirt insert, pocket welt, separate notched lapels, turned collar and a two-face tie knot. It takes the place of the former shirt batch.

Inspected #uniform and #desknear. Total blue triangles 249,491. Graphite broadside 61,447 in 47 colour submissions. All twelve camera comparisons, 48 tests and typecheck passed. A central gap remains between the tie knot and neck and the blade ends before the lapels close. Next, anchor those ends against the jacket surface.

## Official portrait 08 · Collar fit

The upper jacket interrupted the shirt above the knot. The tie blade ended square above the bottom of the notch. Added a closing station at the neck and lower placket, raised the split knot and tapered the blade into the V.

In #uniform, dark interruptions below luma 55 in the 9×403 central strip at (601,154) fell from 695 pixels to zero. Inspected the compact graphite game. Typecheck, 48 tests and twelve camera comparisons passed. The full blue venue is at 249,497 triangles and graphite broadside at 61,453 desktop or 41,060 compact. Next, exercise the full production build and reassess the remaining triangle allowance.

## Geometry 01 · Channel returns

The mounted lettering submitted full end caps embedded in opaque panels. Retained the front faces and complete metal returns, removing 1,122 hidden triangles across the blue venue (249,497 to 248,375). Typecheck and 49 arena tests passed. Browser comparisons of the graphite word, board and badge showed zero changed pixels per 1280 × 720 image. Six camera cuts matched the uncropped render, and the broadcast fixture fell from 61,453 to 60,859 triangles in 47 calls. Inspected the game at 1280 × 720 and 640 × 360. Next check which spectator surfaces can use the recovered budget.

## Geometry 02 · Applause alignment

Compact applause wrists ended 25 to 74 mm apart with 22 mm maximum vertical mismatch because each arm clamped its reach separately. Projected each target onto the elbow bisector and solved a common radial distance. All 249 compact and 168 rear desktop pairs sampled at tick 324 now rest 54 mm apart, within 4 mm vertically to nearest millimetre. Forearms remain 226 to 326 mm long in this group. Typecheck, 51 tests, and all six compact camera comparisons passed. Inspected the 640 game and gallery applause. The triangular hands still pinch to tips and need a contact surface.

## Geometry 03 · Knuckle contact

In the closed pose, measuring the nearest support point of each hand against the meeting plane showed signed gaps from −3 to +13 mm. Recut the palm with a two-vertex contact edge, rolled the transverse axis into the wrist plane and scaled by its projection. Browser inspection of the rest and moving gallery and live compact game showed the closed hands meeting. Both edge endpoints now match within 5 μm in the authored meshes, with no vertex beyond this tolerance through the plane across all measured pairs. Typecheck, 51 tests and six compact cut comparisons passed. The compact broadcast remains at 40,466 triangles. Next measure contact across the animation samples.

## Geometry 04 · Sampled applause

The sinusoidal animation sampled at 24 Hz reached the common edge within 10 μm on only 294/1,118 compact and 198/768 desktop gallery closures in the fixture. Reserved one sample for contact and biased the remaining travel toward a faster closing stroke. All 1,118 and 768 closures now meet, including with an off-grid event at tick 123. Replaced one-sample participation inference with full-cycle counting because a correct closed pose otherwise hides active spectators. Inspected live compact, desktop, applause and gallery cameras. Typecheck, 51 tests and twelve cut comparisons passed. Compact celebration still transferred 12,544 bytes and paused 0. The front three desktop rows still have fist-like palms.

## Geometry 05 · Front-row hands

The front row showed round, forward-facing fists with about 0.35 mm overlap at rest. Extended and tilted the hand along the wrist or the clapping plane, setting width from the support edge of the existing icosahedron. Measured less than 1 μm projected gap in all 81 front-row applauding pairs. Inspected rest, applause and live graphite renders at 1280 and 640 pixels wide. The simplified hands read as paired palms and remain faceted in close-up. Typecheck, 51 tests and six matching camera cuts passed, with 60,859 graphite broadcast triangles and zero held uploads. Feature freeze. Hand off for review.
