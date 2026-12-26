#include "engine/engine.hpp"

#include <cassert>
#include <cmath>
#include <cstdio>

using namespace tt;
using namespace tt::engine;

namespace {
// Fixture components encode command and order markers without simulating contact.
bool intent(Snapshot& s, const InputCommand& input, Events&) noexcept {
    s.players[0].position.x = input.moveX;
    return true;
}
bool pose(Snapshot& s, const InputCommand&, Events&) noexcept {
    s.players[0].paddle.x = s.players[0].position.x;
    return true;
}
bool trigger(Snapshot& s, const InputCommand& i, Events& e) noexcept {
    if (i.swing) e.items[e.count++] = {s.tick, Kind::paddle, 0, s.players[0].paddle, i.power};
    return true;
}
bool count(Snapshot& s, const InputCommand&, Events& e) noexcept {
    s.score[0] += e.count;
    return true;
}
constexpr Systems fixture{intent, pose, trigger, count};
InputCommand command(std::uint32_t tick) {
    InputCommand i{};
    i.moveX = (static_cast<int>(tick % 9) - 4) * 0.25;
    i.power = 2;
    i.swing = tick % 19 == 0;
    return i;
}
}

int main() {
    Snapshot s;
    Events e;
    reset(s, 7);
    assert(valid(s) && s.server == 1 && s.ball.position.z < 0);
    e.count = 99;
    step(s, {}, e);
    assert(s.tick == 1 && e.count == 0);
    auto bad = sanitize({NAN, INFINITY, 12, -3, -4, -INFINITY, true, false});
    assert(!bad.moveX && !bad.moveZ && bad.aimX == 1 && bad.aimZ == -1 &&
           !bad.power && !bad.spin && bad.swing && !bad.serve);
    for (System invalid : std::initializer_list<System>{
        [](Snapshot& a, const InputCommand&, Events&) noexcept { ++a.tick; return true; },
        [](Snapshot& a, const InputCommand&, Events&) noexcept { a.ball.spin.x = NAN; return true; },
        [](Snapshot&, const InputCommand&, Events& out) noexcept { out.count = 17; return true; },
        [](Snapshot&, const InputCommand&, Events& out) noexcept { out.items[0].tick = 0; return true; },
        [](Snapshot&, const InputCommand&, Events&) noexcept { return false; }
    }) {
        assert(!advance_tick(s, command(19), e, {intent, pose, trigger, invalid}));
        assert(s.tick == 1 && !e.count && s.players[0].position.x == 0);
    }
    s.tick = UINT32_MAX;
    step(s, {}, e);
    assert(s.tick == UINT32_MAX && !e.count);
    reset(s, 0);
    s.ball.position.x = 0;
    auto next = s;
    ++next.tick;
    next.ball.position.x = 1;
    next.players[0].rotation = {0, -1, 0, 0};
    auto mid = interpolate(s, next, 0.5);
    assert(mid.tick == 1 && mid.ball.position.x == 0.5 && mid.players[0].rotation.y == 1);
    next.phase = Phase::point;
    assert(interpolate(s, next, 0.1).ball.position.x == 1);

    Simulation sim(0, fixture);
    History<InputCommand, 240> log;
    auto capture = [&](auto id) {
        auto i = command(id);
        assert(log.append(id, i));
        return i;
    };
    auto verify = [&](const Snapshot& state, const Events& events) {
        assert(state.tick == sim.save().clock.tick);
        assert(events.count == (state.tick % 19 == 0));
        assert(state.score[0] == static_cast<int>(state.tick / 19));
        if (events.count) {
            const auto& event = events.items[0];
            assert(event.position.x == command(state.tick).moveX && event.speed == 1);
        }
    };
    for (int i = 0; i < 60; ++i)
        assert(sim.frame(16'666'667, capture, verify).dropped == 0);
    const auto checkpoint = sim.save();
    assert(checkpoint.current.tick == 240);
    for (int i = 0; i < 60; ++i) sim.frame(16'666'667, capture, verify);
    const auto expected = sim.save();
    assert(sim.restore(checkpoint));
    auto replay = [&](auto tick) { return *log.find(tick); };
    for (int i = 0; i < 120; ++i) sim.frame(i%2 ? 8'333'334 : 8'333'333, replay, verify);
    assert(sim.save().clock == expected.clock && sim.current().score[0] == 25);
    auto invalid = checkpoint;
    ++invalid.version;
    assert(!sim.restore(invalid) && sim.current().tick == 480);
    invalid = checkpoint;
    invalid.current.players[0].rotation = {0, 0, 0, 0};
    assert(!sim.restore(invalid) && sim.current().tick == 480);
    // Capturing one system pipeline must not allow restoring it into an
    // unrelated world that would interpret the same state differently.
    Simulation unrelated;
    assert(!unrelated.restore(checkpoint) && unrelated.current().tick == 0);
    Simulation compatible(0, fixture);
    assert(compatible.restore(checkpoint) && compatible.current().tick == 240);
    auto broken = unrelated.save();
    broken.current.players[0].rotation = {0, 0, 0, 2};
    assert(!unrelated.restore(broken));
    broken = unrelated.save();
    broken.components.command[0].power = NAN;
    assert(!unrelated.restore(broken));
    broken = unrelated.save();
    broken.features ^= 1u;
    assert(!unrelated.restore(broken));
#ifdef TT_ENGINE_MOVEMENT
    for (auto field : {&biomech::Motion::stepPhase, &biomech::Motion::lift,
                       &biomech::Motion::stanceWidth, &biomech::Motion::strokeLoad}) {
        broken = unrelated.save();
        broken.components.motion[0].*field = NAN;
        assert(!unrelated.restore(broken));
    }
    broken = unrelated.save();
    broken.components.motion[0].driveRequest.x = NAN;
    assert(!unrelated.restore(broken));
    broken = unrelated.save();
    broken.components.motion[1].plantTicks = -1;
    assert(!unrelated.restore(broken));
    broken = unrelated.save();
    broken.components.motion[0].support = static_cast<biomech::Support>(77);
    assert(!unrelated.restore(broken));
#endif
#ifdef TT_ENGINE_MATCH
    for (const auto phase : {Phase::point, Phase::game, Phase::match}) {
        broken = unrelated.save();
        broken.current.phase = phase;
        assert(!unrelated.restore(broken) && unrelated.current().phase == Phase::ready);
    }
    broken = unrelated.save();
    broken.components.stroke[1].age = 7;
    assert(!unrelated.restore(broken));
    broken = unrelated.save();
    broken.current.score[0] = 5;
    assert(!unrelated.restore(broken));
    broken = unrelated.save();
    broken.components.pauseTicks = -1;
    assert(!unrelated.restore(broken));
#endif
    std::puts("simulation: transactional systems, interpolation and 60->120 Hz replay passed");
}
