#include "engine/engine.hpp"
#include <cassert>
#include <cstdio>

using namespace tt;

int main() {
#ifdef TT_ENGINE_MATCH
    // Observe the actual v1 calls used by architecture's C bridge.
    Snapshot state;
    Events events;
    engine::reset(state, 0);
    int serves = 0, strokes = 0, bounces = 0, points = 0;
    double peak = 0;
    for (unsigned t = 1; t <= 800; ++t) {
        InputCommand input{};
        input.serve = t == 1;
        input.power = .55;
        engine::step(state, input, events);
        assert(state.tick == t && engine::valid(state));
        if (!strokes && state.ball.position.y > peak) peak = state.ball.position.y;
        for (int i = 0; i < events.count; ++i) {
            const auto& event = events.items[i];
            assert(event.tick == t);
            if (event.kind == Kind::serve) ++serves;
            if (event.kind == Kind::paddle) {
                if (strokes == 0) assert(event.side == 0 && state.ball.velocity.z < 0);
                ++strokes;
            }
            if (event.kind == Kind::table) {
                if (bounces < 2) assert(event.side == bounces);
                ++bounces;
            }
            if (event.kind == Kind::point) ++points;
        }
    }
    assert(peak >= 1.18 && serves == 1 && strokes >= 1 && bounces >= 2);
    assert(points == 1 && state.score[0] + state.score[1] == 1);
    assert(state.phase == Phase::ready);
    std::printf("rally: peak %.6f m, %d strokes, %d bounces, one point\n", peak, strokes, bounces);

#ifdef TT_ENGINE_CPU
    // The neutral first serve must permit an opponent return. At tick
    // 395 a second human command should be able to reach that return.
    assert(strokes >= 2 && bounces >= 3);
    engine::reset(state, 0);
    int lastActor = -1;
    int returns = 0;
    for (unsigned t = 1; t <= 650; ++t) {
        InputCommand shot{};
        shot.serve = t == 1;
        shot.swing = t == 395;
        shot.power = .55;
        engine::step(state, shot, events);
        assert(state.tick == t);
        for (int i = 0; i < events.count; ++i) {
            const auto& event = events.items[i];
            if (event.kind != Kind::paddle) continue;
            assert(lastActor != event.side);
            lastActor = event.side;
            if (t >= 395 && lastActor == 0) ++returns;
        }
    }
    assert(returns == 1);
    std::puts("rally: one swing edge returned the opponent shot");
#endif

    // Checkpoint during ascent. Replay must retain the toss, input latch,
    // delayed CPU observations and movement history through adjudication.
    engine::Simulation sim;
    auto serve = [](unsigned tick) {
        InputCommand input{};
        input.serve = tick == 1;
        input.power = .55;
        return input;
    };
    auto sink = [](const Snapshot&, const Events&) {};
    for (int i = 0; i < 4; ++i) sim.frame(50'000'000, serve, sink);
    const auto saved = sim.save();
    assert(saved.components.toss && saved.current.tick == 48);
    auto finish = [&]() {
        for (int i = 0; i < 36; ++i) {
            auto result = sim.frame(50'000'000, serve, sink);
            assert(result.steps == 12 && !result.dropped);
        }
        return sim.save();
    };
    auto first = finish();
    assert(sim.restore(saved));
    auto second = finish();
    assert(first.current.tick == 480 && first.clock == second.clock);
    assert(first.current.score[0] == second.current.score[0]);
    assert(first.current.ball.position.x == second.current.ball.position.x);
    assert(first.current.ball.position.z == second.current.ball.position.z);
    assert(first.components.rules.lastRally().end == second.components.rules.lastRally().end);
    std::puts("rally: rollback from tick 48 to 480 passed");
#else
    std::puts("rally: requires ball, paddle and match modules");
#endif
}
