#include "engine/engine.hpp"

#include <cassert>
#include <cstdio>

using namespace tt;

int main() {
#ifdef TT_ENGINE_BALL
    Snapshot state;
    engine::Components components;
    Events events;
    engine::initialize(state, components, 0);
    state.phase = Phase::rally;
    state.ball = {{0, .80, 1}, {0, -10, 0}, {}};
    assert(engine::tick(state, components, {}, events));
    assert(state.ball.velocity.y > 0 && events.count == 1);
    assert(events.items[0].kind == Kind::table && events.items[0].tick == 1);
    std::puts("ball: table bounce at tick 1");
#ifdef TT_ENGINE_PADDLE
    for (int side = 0; side < 2; ++side) {
        engine::initialize(state, components, 0);
        state.phase = Phase::rally;
        const double sign = side == 0 ? 1 : -1;
        const auto paddle = state.players[side].paddle;
        state.ball = {{paddle.x, paddle.y, paddle.z - sign*.08}, {0, 0, sign*40}, {}};
        assert(engine::tick(state, components, {}, events));
        assert(events.count == 1 && events.items[0].kind == Kind::paddle);
        assert(events.items[0].side == side && state.ball.velocity.z * sign < 0);
        assert((paddle.z - state.ball.position.z)*sign > .09);
        assert(components.split[1 - side]);
    }

    // A net before a predicted blade collision must invalidate that hit.
    engine::initialize(state, components, 0);
    state.phase = Phase::rally;
    state.ball = {{0, .84, -.04}, {0, 0, 30}, {}};
    state.players[0].paddle = {0, .84, .03};
    assert(engine::tick(state, components, {}, events));
    assert(events.count == 1 && events.items[0].kind == Kind::net);
    assert(state.ball.velocity.z < 0);
    std::puts("contact: both ends, residual time and net-before-paddle passed");
#ifdef TT_ENGINE_MATCH
    // An unbounced serve that already crossed the receiver's end line
    // is out even if the receiver then touches it with the blade.
    engine::initialize(state, components, 1);
    auto& rules = components.rules;
    using match::Action;
    using match::Player;
    const match::Toss toss{220, true, true, true, true, true, true, true, true};
    assert(rules.apply({1, Action::TossBall, Player::B}).accepted());
    assert(rules.apply({96, Action::Strike, Player::B, toss}).accepted());
    assert(rules.apply({125, Action::TopBounce, Player::B}).accepted());
    const auto afterBounce = components;
    state.phase = Phase::rally;
    state.tick = 200;
    state.ball = {{.31, 1, 1.50}, {0,0,30}, {}};
    assert(engine::tick(state, components, {}, events));
    assert(events.count == 2 && events.items[0].kind == Kind::paddle);
    assert(events.items[1].kind == Kind::point && events.items[1].side == 0);
    assert(rules.lastRally().reason == match::Reason::BadServe);
    components = afterBounce;
    state.phase = Phase::rally;
    state.tick = 200;
    state.score[0] = state.score[1] = 0;
    state.ball = {{.31, 1, 1.09}, {0, 0, 30}, {}};
    state.players[0].paddle = {.31, 1, 1.16};
    assert(engine::tick(state, components, {}, events));
    assert(events.count == 2 && events.items[0].kind == Kind::paddle);
    assert(events.items[1].kind == Kind::point && events.items[1].side == 1);
    assert(rules.lastRally().reason == match::Reason::Obstruction);
    std::puts("contact: out-of-bounds serve and over-table obstruction credited correctly");
#endif
#endif
#else
    std::puts("contacts: ball adapter unavailable in this checkout");
#endif
}
