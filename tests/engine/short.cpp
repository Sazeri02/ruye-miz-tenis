#include "engine/engine.hpp"
#ifdef TT_ENGINE_MATCH
#include "ball/ball.hpp"
#endif
#include <cassert>
#include <cstdio>

using namespace tt;

int main() {
#ifdef TT_ENGINE_MATCH
    // Leave the receiver at rest and require a real third bounce before
    // the baseline. Compare to an equally light, deep stroke from each end.
    int trials = 0, shortCount = 0, deepCount = 0;
    for (int side : {0, 1}) for (double aim : {-1., -.66, -.33, 0., .33, .66, 1.})
    for (double spin : {-1., -.5, 0., .5, 1.}) for (double depth : {-.88, .88}) {
        engine::Components world;
        Snapshot state;
        engine::initialize(state, world, side);
        const double sign = side ? -1 : 1;
        int hits = 0, bounces = 0;
        for (int tick = 1; tick <= 600 && bounces < 3; ++tick) {
            world.command[side] = tick == 1
                ? InputCommand{0, 0, sign*aim, sign*depth, .166, spin, false, true}
                : InputCommand{};
            const auto prev = state;
            ++state.tick;
            Events out{};
            if (bounces < 2) assert(engine::rally(prev, state, world, out));
            else {
                assert(ball::step(state, out));
                if (state.ball.position.y < ball::radius) break;
            }
            for (int i = 0; i < out.count; ++i) {
                const auto& event = out.items[i];
                if (event.kind == Kind::paddle) ++hits;
                assert(event.kind != Kind::net);
                if (event.kind == Kind::table) {
                    assert(event.side == (bounces ? 1-side : side));
                    ++bounces;
                }
            }
            if (state.phase == Phase::point) break;
        }
        assert(hits == 1 && bounces >= 2);
        if (bounces == 3) ++(depth > 0 ? shortCount : deepCount);
        ++trials;
    }
    std::printf("short: %d doubles on short, %d on deep, %d total serves\n",
                shortCount, deepCount, trials);
    assert(shortCount == 70 && deepCount == 0);
#endif
}
