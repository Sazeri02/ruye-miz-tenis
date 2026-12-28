#include "engine/engine.hpp"
#include <algorithm>
#include <cassert>
#include <cmath>
#include <cstdio>

#ifdef TT_ENGINE_MATCH
#include "paddle/counter.hpp"

namespace {
using namespace tt;

// Begin after a legal service bounce. Use the same low block and a
// rotated copy at the other end. There is no CPU choice in these feeds.
struct Receive {
    Snapshot state{};
    engine::Components world{};
    int side;
    double sign;

    Receive(int actor, double x, double vx) : side(actor), sign(side ? -1 : 1) {
        engine::initialize(state, world, 1-side);
        using match::Action;
        auto& rules = world.rules;
        const auto server = rules.score().server;
        const match::Toss toss{220, true, true, true, true, true, true, true, true};
        assert(rules.apply({1, Action::TossBall, server}).accepted());
        assert(rules.apply({96, Action::Strike, server, toss}).accepted());
        assert(rules.apply({125, Action::TopBounce, server}).accepted());
        assert(rules.apply({247, Action::TopBounce, match::other(server)}).accepted());
        state.tick = 300;
        state.phase = Phase::rally;
        state.ball = {{sign*x, .96, sign*1.12}, {sign*vx, .45, sign*4.6}, {sign*105, 0, 0}};
        auto& player = state.players[side];
        player.position.x = sign*(x - .20);
        player.paddle.x = player.position.x + sign*.31;
    }

    Events step(double aim, bool swing) {
        // Block profile with a fourteen-tick hold and no depth modifier.
        world.command[side] = {0, 0, sign*aim, 0, .1666, -.04, swing, false};
        const auto previous = state;
        ++state.tick;
        Events events{};
        assert(engine::rally(previous, state, world, events));
        return events;
    }

    double face() const {
        const auto q = state.players[side].rotation;
        return sign*2*(q.w*q.y + q.x*q.z); // local +Z projected on court X
    }
};

struct Shot {
    double face{}, x{}, depth{};
    bool direct{};
};

Shot block(int side, double x, double vx, double aim) {
    Receive feed(side, x, vx);
    Shot shot{};
    paddle::Placement forecast{};
    for (int age = 1; age <= Hz; ++age) {
        const auto before = feed.state;
        const double priorFace = feed.face();
        // Reverse input after commitment for the rotated trial.
        const auto events = feed.step(side && age > 1 ? -aim : aim, age == 1);
        if (std::abs(x) >= .50) {
            const auto change = std::abs(feed.face() - priorFace);
            assert(change < .05);
            if (age == 1) assert(change < .015);
        }
        for (int i = 0; i < events.count; ++i) {
            const auto& e = events.items[i];
            if (forecast.first == paddle::Landing::Unknown) {
                assert(e.kind == Kind::paddle && e.side == side);
                // Reconstruct the strike from the two blade poses. Free
                // flight must explain the landing without later steering.
                auto end = before.ball;
                assert(!ball::advance(end).count);
                const auto hit = paddle::sweepFlight(before.ball, end,
                    before.players[side], feed.state.players[side]);
                forecast = paddle::placement(hit);
                assert(forecast.first != paddle::Landing::Unknown);
                shot.face = feed.face();
            } else {
                shot.direct = e.kind == Kind::table && e.side != side;
                if (shot.direct) {
                    assert(forecast.first == paddle::Landing::Table);
                    assert(std::abs(e.position.x - forecast.centre.x) < 1e-8);
                    assert(std::abs(e.position.z - forecast.centre.z) < 1e-8);
                } else {
                    assert(forecast.first == paddle::Landing::BelowTable);
                    if (e.kind == Kind::floor) {
                        assert(std::abs(e.position.x) > ball::halfWidth);
                    } else {
                        // The umpire now awards a long ball once the entire
                        // sphere clears the receiving end. The independently
                        // forecast floor landing must still miss the side.
                        assert(e.kind == Kind::point && e.side == 1-side);
                        assert(-feed.sign*feed.state.ball.position.z > ball::halfLength+ball::radius);
                        assert(std::abs(forecast.centre.x) > ball::halfWidth);
                    }
                }
                shot.x = feed.sign*e.position.x;
                shot.depth = -feed.sign*e.position.z;
                return shot;
            }
        }
    }
    assert(false && "no surface after block");
    return {};
}

void lateral_blend() {
    // Move the same feed across both sidelines in 5 mm increments.
    // Neither the centre nor the outer lane may switch the face abruptly.
    for (double aim : {-1., 0., 1.}) {
        double previous = 0, centre = 0;
        for (int i = -160; i <= 160; ++i) {
            Receive feed(0, i*.005, 0);
            for (int age = 1; age <= 18; ++age) feed.step(aim, age == 1);
            if (i > -160) assert(std::abs(feed.face() - previous) < .006);
            if (i == -32) centre = feed.face();
            if (std::abs(i) <= 32) assert(std::abs(feed.face() - centre) < 1e-9);
            previous = feed.face();
        }
    }
}

void commitment() {
    for (int side : {0, 1}) {
        Receive normal(side, .50, .60);
        assert(!normal.step(-.88, true).count);
        auto missed = normal;
        // Move the ball away after the swing has begun. Even before
        // contact the blade must follow exactly the same path.
        missed.state.ball.position.x += .5*normal.sign;
        int hits = 0;
        for (int age = 2; age <= 33; ++age) {
            const auto events = normal.step(0, false);
            for (int j = 0; j < events.count; ++j)
                hits += events.items[j].kind == Kind::paddle;
            assert(!missed.step(.88, false).count);
            const auto a = normal.state.players[side], b = missed.state.players[side];
            assert(a.paddle.x == b.paddle.x && a.paddle.y == b.paddle.y && a.paddle.z == b.paddle.z);
            assert(a.rotation.x == b.rotation.x && a.rotation.y == b.rotation.y &&
                   a.rotation.z == b.rotation.z && a.rotation.w == b.rotation.w);
        }
        assert(hits == 1);
    }
}
} // namespace
#endif

int main() {
#ifdef TT_ENGINE_MATCH
    int direct = 0;
    double smallest = 2, largest = 0;
    for (double x : {-.5, -.35, 0., .35, .5}) {
        const double vx = x == 0 ? 0 : std::copysign(.6, x);
        Shot previous;
        for (int i = -20; i <= 20; ++i) {
            const auto a = block(0, x, vx, i*.05);
            const auto b = block(1, x, vx, i*.05);
            assert(a.direct && b.direct);
            direct += 2;
            assert(std::abs(a.x - b.x) < 1e-8 && std::abs(a.depth - b.depth) < 1e-8);
            if (i > -20) {
                assert(a.face > previous.face);
                smallest = std::min(smallest, a.x - previous.x);
                largest = std::max(largest, a.x - previous.x);
            }
            if (i == -20) assert(a.x < -.10);
            if (i == 20) assert(a.x > .10);
            previous = a;
        }
    }
    assert(smallest > .003 && largest < .06);
    // A wider, faster feed can still carry an outward shot off the side.
    for (int side : {0, 1}) assert(!block(side, .60, .80, .88).direct);
    lateral_blend();
    commitment();
    std::printf("return aim: %d mirrored landings, %.2f to %.2f mm per 0.05 input\n",
                direct, 1000*smallest, 1000*largest);
#endif
}
