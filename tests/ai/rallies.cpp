#include "ai/opponent.hpp"
#include <cassert>
#include <cstdio>
#include <tuple>

using namespace tt;
using namespace tt::ai;

static auto axes(InputCommand c) {
    return std::make_tuple(c.moveX,c.moveZ,c.aimX,c.aimZ,c.power,c.spin,c.swing,c.serve);
}

static void check(InputCommand c) {
    assert(c.moveX*c.moveX+c.moveZ*c.moveZ <= 1.000001);
    assert(std::abs(c.aimX) <= 1 && std::abs(c.aimZ) <= 1);
    assert(c.power >= 0 && c.power <= 1 && std::abs(c.spin) <= 1);
    assert(!c.swing || !c.serve);
}

static void fixture(int side, Skill level, int seed, bool out) {
    const double sign = side ? -1 : 1;
    Opponent bot(seed, level, side), mirror = bot;
    Snapshot s{};
    s.server = side;
    auto& p = s.players[side].position;
    p = {0, 0, 1.96*sign};
    int serves = 0;
    for (; s.tick < 300; ++s.tick) {
        const auto c = bot.step(s);
        check(c);
        assert(axes(c) == axes(mirror.step(s)));
        if (c.serve) ++serves;
    }
    assert(serves == 1);
    s.phase = Phase::rally;
    auto& ball = s.ball.position;
    ball = {out ? .91 : .03, 1.10, -1.65*sign};
    Vec3 v{1., .8, sign*7.};
    int swings = 0;
    for (int i = 0; i < 190; ++i, ++s.tick) {
        auto other = s;
        other.ball.velocity = {100, 20, -500};
        other.ball.spin = {-45, 50, 1234};
        const auto c = bot.step(s);
        assert(axes(c) == axes(mirror.step(other)));
        assert(axes(c) == axes(bot.step(s)));
        if (i <= profile(level).latencyTicks) assert(!c.swing && std::abs(c.moveX) < 1e-5);
        check(c);
        if (c.swing) {
            ++swings;
            assert(c.aimZ*sign < 0);
            assert(i >= 78 && i <= 140);
        }
        p.x += c.moveX * 3 * Dt;
        p.z += c.moveZ * 3 * Dt;
        // Independent analytic fixture with a single table impulse.
        ball.x += v.x * Dt;
        ball.z += v.z * Dt;
        ball.y += v.y * Dt - .5*9.81*Dt*Dt;
        v.y -= 9.81*Dt;
        if (ball.y < .78 && v.y < 0 && std::abs(ball.z) < 1.37 && std::abs(ball.x) < .7625) {
            v.y *= -.87;
            v.z *= .92;
            ball.y = .78;
        }
    }
    assert(swings == (out ? 0 : 1));
    assert(out || bot.placementBias() > 0.f);
    s.phase = Phase::point;
    assert(axes(bot.step(s)) == axes(InputCommand{}));
}

int main() {
    for (int i = 0; i < 3; ++i)
        for (int side = 0; side < 2; ++side)
            for (int seed = 1; seed <= 100; ++seed)
                for (bool out : {false,true}) fixture(side, Skill(i), seed*7919, out);
    std::puts("1200 feeds, 600 returns, 0 swings on 600 wide balls, replay identical");
}
