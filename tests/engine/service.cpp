#include "engine/engine.hpp"
#include <cassert>
#include <cstdio>

using namespace tt;

int main() {
#if defined(TT_ENGINE_MATCH) && defined(TT_ENGINE_MOVEMENT)
    // A let holds the ready phase. The controls still accept serve
    // edges here. A second press must not replace the committed shot.
    for (int edge : {1, 11, 59, 60, 61}) {
        Snapshot state;
        engine::Components world;
        engine::initialize(state, world, 0);
        world.pauseTicks = 60;
        Events events{};
        int starts = 0;
        for (int t = 1; t <= 120; ++t) {
            InputCommand input{};
            if (t == edge) input = {0, 0, .3, -.2, .55, .1, false, true};
            if (t == edge + 1) input = {0, 0, -.7, .5, .9, -.5, false, true};
            assert(engine::tick(state, world, input, events));
            for (int i = 0; i < events.count; ++i) {
                if (events.items[i].kind != Kind::serve) continue;
                ++starts;
                assert(state.tick == 61);
                assert(world.service.aimX == .3 && world.service.aimZ == -.2);
                assert(world.service.power == .55 && world.service.spin == .1);
            }
        }
        assert(starts == 1);
    }
    std::puts("service: one original edge after each of five let timings");
#else
    std::puts("service: requires the movement and match adapters");
#endif
}
