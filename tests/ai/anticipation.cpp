// Synthetic position streams. The near-net forecast may guide a step,
// but it cannot authorize a swing, teach a placement or shorten latency.
#include "ai/opponent.hpp"
#include <cassert>
#include <cstdio>
#include <limits>

using namespace tt;
using namespace tt::ai;

static void tape(float height, float end, bool playable, bool shift) {
    detail::Flight flight;
    flight.observe({-Dt, {-.38f, height, -1.5f}, 0});
    constexpr double duration = .4, bounce = .72 * duration;
    const double lift = (.02 - height) / bounce + 4.905 * bounce;
    for (int i = 0; i <= 2; ++i) {
        const double t = i * Dt;
        const double u = t / (duration - .13 * (duration - bounce));
        flight.observe({t, {float(-.38 + u * (end + .38)),
                            float(height + t * (lift - 4.905 * t)), float((u - .5) * 3.12)}, 0});
    }
    assert(flight.countering());
    float lane = 99;
    const auto hit = flight.predict(41 * Dt, 1.56f, &lane);
    assert(hit.playable == playable && flight.predict(41 * Dt, 1.56f).playable == playable);
    assert(shift ? std::abs(lane - end) < .02f : lane == 0);
}

static Snapshot incoming(int side, int tick, double x) {
    Snapshot s{};
    const double sign = side ? -1 : 1;
    s.phase = Phase::rally;
    s.tick = tick;
    s.players[side].position.z = sign * 1.96;
    const double t = tick * Dt, b = std::max(0., t - .35);
    const double y = b ? .78 + b * (2.3 - 4.905 * b) : 1.1 + t * (.8 - 4.905 * t);
    s.ball.position = {x, y, sign * (-1.65 + 7 * t - .56 * b)};
    return s;
}

static void occlusion(Skill skill, int side, int direction, int start, unsigned seed) {
    Opponent clear(seed, skill, side), hidden = clear;
    const int first = start + profile(skill).latencyTicks;
    double previous = 0;
    for (int i = 0; i <= first + 8; ++i) {
        auto s = incoming(side, i, .65 * direction);
        const auto expected = clear.step(s);
        if (i >= start) s.ball.position.x = std::numeric_limits<double>::quiet_NaN();
        const auto actual = hidden.step(s);
        assert(!actual.swing && hidden.placementBias() == 0);
        // A constant lane gives the same stance while the delayed view is
        // missing. The fourth missing observation must release that stance.
        if (i == first) assert(direction * actual.moveX > 0);
        if (i < first + 3) assert(std::abs(actual.moveX - expected.moveX) < 1e-6);
        if (i == first + 3) assert(std::abs(actual.moveX) < std::abs(previous));
        previous = actual.moveX;
    }
}

static void cover(Skill skill, int side) {
    Opponent left(73, skill, side), right = left;
    const int change = 150;
    const int visible = change + profile(skill).latencyTicks;
    int swings = 0;
    for (int i = 0; i <= visible + 8; ++i) {
        auto s = incoming(side, i, 0.);
        if (i > 112) {
            const double t = (i - 112) * Dt;
            const double b = std::max(0., t - .35);
            const double y = b ? .78 + b * (2.3 - 4.905 * b) : 1.1 + t * (.8 - 4.905 * t);
            s.ball.position = {0., y, (side ? -1 : 1) * (1.56 - 7 * t + .56 * b)};
        }
        s.players[1-side].position.x = i < change ? 0 : -.9;
        const auto a = left.step(s);
        s.players[1-side].position.x *= -1;
        const auto b = right.step(s);
        assert(a.swing == b.swing && a.moveZ == b.moveZ);
        swings += a.swing;
        if (i < visible) assert(a.moveX == b.moveX);
        if (i == visible) assert(a.moveX > b.moveX);
        if (i == visible + 8) assert(a.moveX > 0 && b.moveX < 0);
    }
    assert(swings == 1);
}

int main() {
    tape(.19f, .88f, false, false); // clearly too low
    tape(.24f, .88f, false, true);  // marginal clearance
    tape(.24f, 1.7f, false, false); // no legal bounce
    tape(.33f, .88f, true, false);
    for (auto skill : {Skill::club, Skill::advanced, Skill::elite})
    for (int side : {0,1}) {
        cover(skill, side);
        for (int direction : {-1,1})
        for (int start : {8,12,16,20,24})
        for (unsigned seed : {1,2,3}) occlusion(skill, side, direction, start, seed);
    }
    std::puts("4 net forecasts, 6 delayed cover changes, 180 bounded tracking gaps");
}
