#include "engine/engine.hpp"

#if defined(TT_ENGINE_PADDLE)
#include "ball/ball.hpp"
#include "paddle/paddle.hpp"
#endif

#include <cassert>
#include <cmath>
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

    // A straight-line prediction at 40 m/s runs 1.8 mm beyond the
    // integrated flight. Compare actual blade events against the solver's
    // free-flight endpoint on each side of the face, at both ends.
    for (int side : {0, 1}) {
        const double sign = side ? -1. : 1.;
        for (int i = 0; i <= 36; ++i) {
            engine::initialize(state, components, 0);
            state.phase = Phase::rally;
            const auto p = state.players[side].paddle;
            const double face = p.z - sign*(paddle::Equipment{}.halfDepth + ball::radius);
            state.ball = {{p.x, p.y, face - sign*(40*Dt - i*.0001)}, {0, 0, sign*40}, {}};
            auto freeEnd = state.ball;
            assert(!ball::advance(freeEnd).count);
            assert(engine::tick(state, components, {}, events));
            // The CPU can start retreating on the first tick. Use the
            // actual final face and verify this is still a central hit.
            const auto final = state.players[side].paddle;
            assert(std::abs(final.x - p.x) < .01 && std::abs(final.y - p.y) < .01);
            const double gap = sign*(face + (final.z - p.z) - freeEnd.position.z);
            if (gap > 0) {
                assert(events.count == 0 && state.ball.position.z == freeEnd.position.z);
            } else {
                assert(events.count == 1 && events.items[0].kind == Kind::paddle);
                assert(state.ball.velocity.z*sign < 0);
            }
        }
    }
    std::puts("contact: 74 drag-sensitive blade approaches matched free flight");

    // A net before a predicted blade collision must invalidate that hit.
    engine::initialize(state, components, 0);
    state.phase = Phase::rally;
    state.ball = {{0, .84, -.04}, {0, 0, 30}, {}};
    state.players[0].paddle = {0, .84, .03};
    assert(engine::tick(state, components, {}, events));
    assert(events.count == 1 && events.items[0].kind == Kind::net);
    assert(state.ball.velocity.z < 0);
    std::puts("contact: both ends, residual time and net-before-paddle passed");

    // A blade behind the initial trajectory can meet the net rebound,
    // then send it back into the mesh, all within a single tick.
    for (int side : {0, 1}) {
        const double sign = side ? -1. : 1.;
        for (int gap : {52, 56, 62}) {
            engine::initialize(state, components, 0);
            state.phase = Phase::rally;
            state.ball = {{0, .84, sign*.024}, {0, 0, -sign*30}, {}};
            state.players[side].paddle = {0, .84, sign*gap*.001};
            auto candidate = state;
            ++candidate.tick;
            engine::PaddleApproach incoming;
            Events contacts{};
            assert(engine::contacts(state, candidate, contacts, &incoming));
            if (gap <= 56) {
                // Opposite of the direction at the beginning of the tick.
                assert(sign*incoming.velocity[1].z > 3);
            }
            assert(engine::tick(state, components, {}, events));
            assert(events.count == (gap == 52 ? 3 : gap == 56 ? 2 : 1));
            assert(events.items[0].kind == Kind::net);
            if (gap <= 56) {
                assert(events.items[1].kind == Kind::paddle && events.items[1].side == side);
                assert(components.split[1 - side]);
            }
            if (gap == 52) assert(events.items[2].kind == Kind::net);
            assert((sign*state.ball.velocity.z < 0) == (gap == 56));
        }
    }
    std::puts("contact: mirrored one, two and three impact rebound paths passed");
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
    // Near the sideline a rising ball can pass its apex before an
    // attempted volley. Report the incoming segment at the blade.
    for (double upward : {.01, .04}) {
        engine::initialize(state, components, 1);
        components = afterBounce;
        state.tick = 200;
        state.phase = Phase::rally;
        state.players[0].position.x = .46;
        state.players[0].paddle = {.77, 1, 1.34};
        state.ball = {{.77, 1, 1.22}, {0, upward, 30}, {}};
        assert(engine::tick(state, components, {}, events));
        assert(events.count == 2 && events.items[0].kind == Kind::paddle);
        assert(events.items[1].kind == Kind::point);
        if (upward == .01) {
            assert(events.items[1].side == 1);
            assert(rules.lastRally().reason == match::Reason::Obstruction);
        } else {
            assert(events.items[1].side == 0);
            assert(rules.lastRally().reason == match::Reason::BadServe);
        }
    }
    std::puts("contact: before and after apex credited using velocity at the blade");
    std::puts("contact: out-of-bounds serve and over-table obstruction credited correctly");
#endif
#endif
#else
    std::puts("contacts: ball adapter unavailable in this checkout");
#endif
}
