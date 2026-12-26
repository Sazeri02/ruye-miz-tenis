# Department 11 · Arena

The public entry is `src/arena/index.ts` → `createModule(ctx)`. The host supplies its own lights and renderer. Run `npm ci`, `npm run build`, `npm test -- tests/arena`, then `npm run dev` and open `/tests/arena/`, adding `#side`, `#net` or `#wide` to inspect alternate views. The test fixture uses independent lighting. Renderer counters below cover one colour pass at 1280 × 720 in Chromium WebGL2 with software rendering. Shadow passes and frame time are separate.

## 01 · Establish collision-aligned court

The baseline at 103eb86 printed a tooling banner with no 3D scene. Mounted a regulation inlaid table, 205 net strands, clamp assemblies, floor and 24 rigid dark boards via the studio contract. Typecheck and production build passed. Four Vitest checks passed, including the 760 mm plane and the 152.5 mm net height and outside post offset. Chromium rendered four camera positions with 18 calls and 7,306 triangles each. The close view resolves individual crossings. The side and game views show open black space beyond the boards. Next, enclose the court with tiered seating, safe aisles and architectural framing.

The app at this revision does not load modules yet. Measurements are from the fixture calling the exported module, independent of the shared entry. No footage-based measurements were available.
