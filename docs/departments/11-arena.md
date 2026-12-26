# Department 11 · Arena

The public entry is `src/arena/index.ts` → `createModule(ctx)`. The host supplies its own lights and renderer. Run `npm ci`, `npm run build`, `npm test -- tests/arena`, then `npm run dev` and open `/tests/arena/`, adding `#side`, `#net` or `#wide` to inspect alternate views. The test fixture uses independent lighting. Renderer counters below cover one colour pass at 1280 × 720 in Chromium WebGL2 with software rendering. Shadow passes and frame time are separate.

## 01 · Establish collision-aligned court

The baseline at 103eb86 printed a tooling banner with no 3D scene. Mounted a regulation inlaid table, 205 net strands, clamp assemblies, floor and 24 rigid dark boards via the studio contract. Typecheck and production build passed. Four Vitest checks passed, including the 760 mm plane and the 152.5 mm net height and outside post offset. Chromium rendered four camera positions with 18 calls and 7,306 triangles each. The close view resolves individual crossings. The side and game views show open black space beyond the boards. Next, enclose the court with tiered seating, safe aisles and architectural framing.

The app at this revision does not load modules yet. Measurements are from the fixture calling the exported module, independent of the shared entry. No footage-based measurements were available.

## 02 · Close the sightlines

The empty horizon at c9f76ee is now enclosed by seven stepped rows on each side, 880 seat shells, rails, glazing, a rear gallery and roof trusses. A first stand inspection revealed that the glass blocked part of a stair. Recomputed exclusions using both panel edges. Chromium #stand and game views now show a clear aisle and continuous tiers. Five tests including seat/glass clearance and the build passed. Game and wide views measured 20 calls and 47,902 triangles. Empty seats still make the venue look like a rehearsal. Next, populate them with varied spectators.

## 03 · Fill the stands

At c4b2cc4 all 880 seats were empty. Added seeded spectators with varied clothing, hair, pose and orientation. Stand inspection caught incomplete lower bodies in the rear and flat faces. Added bent leg and head profiles, then reduced 378,186 desktop triangles to 218,796 by simplifying distant figures. Chromium game/side measured 30 calls, compact at 640 CSS px used 25 calls and 126,526 triangles. All 728 occupants are retained. Build and six tests passed. The figures are static, designed for court cameras. Close-ups reveal low polygon detail. The empty production lanes are especially visible at the two ends. Next, fill these with camera platforms and add officiating furniture.
