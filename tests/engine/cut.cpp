#include "engine/engine.hpp"
#include <cassert>
#include <cstdio>

using namespace tt;

int main() {
#ifdef TT_ENGINE_MATCH
    // Drive the rally orchestrator directly to give each end identical
    // commands. Inspect spin at contact before a table bounce changes it.
    int serves = 0;
    for (int side : {0, 1}) {
        const double sign = side ? -1 : 1;
        for (double aim : {-1., -.88, 0., .88, 1.}) for (double depth : {-1., -.88, 0., .88, 1.})
        for (double power : {.12, .28, .45, .6, .76, .9, 1.}) for (double spin : {-1., 1.}) {
            Snapshot state;
            engine::Components world;
            engine::initialize(state, world, side);
            int hits = 0, bounces = 0;
            for (int tick = 1; tick <= 400 && bounces < 2; ++tick) {
                world.command[side] = tick == 1
                    ? InputCommand{0, 0, sign*aim, sign*depth, power, spin, false, true}
                    : InputCommand{};
                const auto previous = state;
                ++state.tick;
                Events out{};
                assert(engine::rally(previous, state, world, out));
                for (int i = 0; i < out.count; ++i) {
                    const auto& event = out.items[i];
                    if (event.kind == Kind::paddle) {
                        ++hits;
                        assert(event.side == side && -spin*sign*state.ball.spin.x > 0);
                    }
                    if (event.kind == Kind::table) {
                        assert(event.side == (bounces ? 1-side : side));
                        ++bounces;
                    }
                    assert(event.kind != Kind::net && event.kind != Kind::point);
                }
            }
            assert(hits == 1 && bounces == 2);
            ++serves;
        }
    }
    std::printf("service: %d mirrored signed serves, all clean second bounces\n", serves);
#endif
}
