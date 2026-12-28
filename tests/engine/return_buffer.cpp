#include "engine/engine.hpp"
#include <algorithm>
#include <cassert>
#include <cmath>
#include <cstdio>

using namespace tt;

#if defined(TT_ENGINE_MATCH) && defined(TT_ENGINE_CPU) && defined(TT_ENGINE_MOVEMENT)
namespace {
InputCommand shot(unsigned t, unsigned retry) {
    return {0, 0, 0, 0, .55, 0, t == 331 || t == retry, t == 1};
}

// A swing at 331 misses. Tick 364 is the next free stroke. A real
// second attempt should play out as if the player pressed on that tick.
void boundary(unsigned retry, unsigned fps) {
    engine::Simulation sim;
    int swings = 0, hits = 0, landings = 0;
    const auto input = [=](unsigned t) { return shot(t, retry); };
    const auto observe = [&](const Snapshot& state, const Events& events) {
        if (sim.save().components.stroke[0].age == 2) {
            assert(state.tick == (swings == 0 ? 331u : 364u));
            ++swings;
        }
        for (int i = 0; i < events.count; ++i) {
            const auto& e = events.items[i];
            if (e.tick > 364 && e.kind == Kind::paddle && !e.side) ++hits;
            if (e.tick > 364 && e.kind == Kind::table && e.side) ++landings;
        }
    };
    // Cover both no-step frames and batches spanning the entire buffer.
    std::uint64_t elapsed = 0;
    for (unsigned frame = 1; frame <= fps * 3 && sim.current().tick < 500; ++frame) {
        const auto next = 1'000'000'000ULL * frame / fps;
        const auto result = sim.frame(next - elapsed, input, observe);
        // Nanosecond rounding at 15 Hz occasionally makes 17 ticks due.
        const auto due = next * Hz / 1'000'000'000 - elapsed * Hz / 1'000'000'000;
        assert(result.steps == std::min(16ULL, due) && result.dropped == due - result.steps);
        elapsed = next;
    }
    assert(sim.current().tick >= 500);
    const bool accepted = retry >= 360;
    assert(swings == 1 + accepted && hits == accepted && landings == accepted);
}

void selection() {
    // Restore the same pending shot with and without a newer selection.
    // Movement must come from the commit tick, never the buffered edge.
    engine::Simulation sim;
    const auto sink = [](const Snapshot&, const Events&) {};
    const auto input = [](unsigned t) {
        if (t == 360) return InputCommand{1, -1, -.7, .3, .6, -.8, true, false};
        return shot(t, 0);
    };
    for (int i = 0; i < 30; ++i) assert(sim.frame(50'000'000, input, sink).steps == 12);
    const auto cp = sim.save();
    assert(cp.current.tick == 360 && cp.components.pendingReturn);
    auto reject = [&](auto edit) {
        auto bad = cp;
        edit(bad);
        assert(!sim.restore(bad));
        const auto saved = sim.save();
        assert(saved.current.tick == 360 && saved.components.pendingReturn &&
               saved.components.pendingReturn->aimX == -.7);
    };
    reject([](auto& save) { save.version = 4; });
    reject([](auto& save) { save.components.pendingReturn->tick = 359; });
    reject([](auto& save) { save.components.pendingReturn->tick = 361; });
    reject([](auto& save) { save.components.pendingReturn->power = NAN; });
    reject([](auto& save) { save.components.pendingReturn->spin = 1.1; });
    reject([](auto& save) { save.components.stroke[0].age = 30; });
    for (unsigned replace : {0, 362, 364}) {
        assert(sim.restore(cp));
        sim.pause(true);
        assert(!sim.frame(1'000'000'000, input, sink).steps);
        sim.pause(false);
        const auto update = [=](unsigned t) {
            if (t == replace) return InputCommand{-.5, .4, 2, -.5, -.1, .8, true, false};
            return InputCommand{-.5, .4};
        };
        for (int i = 0; i < 4; ++i) {
            assert(sim.frame(4'166'667, update, sink).steps == 1);
            // Include the age-zero checkpoint immediately before commitment.
            assert(sim.restore(sim.save()));
        }
        const auto result = sim.save();
        const auto& c = result.components;
        assert(result.current.tick == 364 && !c.pendingReturn);
        assert(c.stroke[0].age == 2 && c.motion[0].strokeTicks == 55);
        const auto& command = c.stroke[0].command;
        assert(command.swing && !command.serve && command.moveX == -.5 && command.moveZ == .4);
        assert(command.aimX == (replace ? 1 : -.7) && command.aimZ == (replace ? -.5 : .3));
        assert(command.power == (replace ? 0 : .6) && command.spin == (replace ? .8 : -.8));
    }
}

void cancellation() {
    Snapshot state;
    engine::Components world;
    engine::initialize(state, world, 0);
    for (unsigned t = 1; t <= 550; ++t) {
        auto input = shot(t, 0);
        // A speculative swing while the opponent is receiving cannot
        // queue another one. Later the floor ends the point mid-buffer.
        input.swing = t == 105 || t == 134 || t == 491 || t == 520;
        Events events{};
        assert(engine::tick(state, world, input, events));
        if (t == 134) assert(!world.pendingReturn);
        if (t == 520) assert(world.pendingReturn);
        if (t >= 523) assert(state.phase == Phase::point && !world.pendingReturn);
    }
}
} // namespace
#endif

int main() {
#if defined(TT_ENGINE_MATCH) && defined(TT_ENGINE_CPU) && defined(TT_ENGINE_MOVEMENT)
    for (unsigned fps : {15, 30, 60, 144, 240, 360})
        for (unsigned retry : {359, 360, 361, 362, 363, 364}) boundary(retry, fps);
    selection();
    cancellation();
    std::puts("return buffer: 36 cadence/edge pairs, movement, replacement, pause and cancellation passed");
#else
    std::puts("return buffer: requires all native gameplay adapters");
#endif
}
