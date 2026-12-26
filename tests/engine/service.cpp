#include "engine/engine.hpp"
#include <cassert>
#include <cmath>
#include <cstdio>
#include <utility>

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

    engine::Simulation sim;
    auto input = [](unsigned tick) {
        return InputCommand{1, 0, .1, 0, .5, 0, false, tick == 151};
    };
    auto sink = [](const Snapshot&, const Events&) {};
    for (int frame = 0; frame < 16; ++frame)
        assert(sim.frame(50'000'000, input, sink).steps == 12);
    const auto pending = sim.save();
    assert(pending.components.preparing);
    auto reject = [&](auto alter) {
        auto changed = pending;
        alter(changed.components);
        assert(!sim.restore(changed));
        assert(sim.current().tick == pending.current.tick);
    };
    reject([](auto& c) { c.stance.x = NAN; });
    reject([](auto& c) { c.stance.z = 0; });
    reject([](auto& c) { c.stance.x = 95; });
    reject([](auto& c) { c.service.serve = false; });
    reject([](auto& c) { c.stroke[0].rise = NAN; });
    auto finish = [&]() {
        int toss = 0, hit = 0;
        auto observe = [&](const Snapshot& state, const Events& events) {
            for (int i = 0; i < events.count; ++i) {
                if (events.items[i].kind == Kind::serve) toss = state.tick;
                if (events.items[i].kind == Kind::paddle && !hit) hit = state.tick;
            }
        };
        for (int frame = 0; frame < 45; ++frame)
            assert(sim.frame(50'000'000, input, observe).steps == 12);
        assert(toss > 192 && hit > toss);
        return std::pair{toss, hit};
    };
    const auto first = finish();
    assert(sim.restore(pending));
    assert(finish() == first);
    std::printf("service: setup checkpoint restored toss %d, hit %d\n", first.first, first.second);
#else
    std::puts("service: requires the movement and match adapters");
#endif
}
