// Synthetic position-only exchanges isolate intent. See counters.cpp for
// the physical first-bounce test with two full-engine players.
#include "ai/opponent.hpp"
#include <cassert>
#include <cmath>
#include <cstdio>

using namespace tt;
using namespace tt::ai;

struct Decision {
    Style style;
    Stroke stroke;
    InputCommand command;
    float lane;
    unsigned tick;
};

struct Receiver {
    double x{}, velocity{};
    unsigned seenTick{};
    bool hide{};
    double position(unsigned tick) const {
        if (hide && tick > seenTick) return -.55;
        return std::clamp(x + velocity * (double(tick) - seenTick) * Dt, -.6, .6);
    }
};

// Observe the outgoing ball first, then a reversal, then one table bounce.
// Height specifies the scripted arc at 1.56 m, not the observer's estimate.
static Decision exchange(unsigned seed, double speed, double height, Receiver receiver = {},
                         double stance = 0, bool pressure = false, int side = 0) {
    Opponent cpu(seed, Skill::advanced, side);
    Snapshot s{};
    const double sign = side ? -1 : 1;
    s.phase = Phase::rally;
    s.players[side].position = {sign * stance, 0, sign * 1.96};
    s.players[1-side].position.z = -sign * 1.96;
    if (pressure) s.score[0] = s.score[1] = 9;
    const double bounce = (1.50 + .35) / speed;
    const double flight = (1.56 - .35) / (.92 * speed);
    const double lift = (.02 - .28) / bounce + 4.905 * bounce;
    const double rise = (height - .02) / flight + 4.905 * flight;
    for (int i = -24; i < 300; ++i, ++s.tick) {
        const double t = i * Dt;
        const double b = std::max(t - bounce, 0.);
        const double z = -1.50 + speed * (std::abs(t) - .08 * b);
        const double y = t < 0 ? .28 : b > 0 ? .02 + b * (rise - 4.905 * b)
                                               : .28 + t * (lift - 4.905 * t);
        s.ball.position = {0, .76 + y, sign * z};
        s.players[1-side].position.x = sign * receiver.position(s.tick);
        const auto c = cpu.step(s);
        if (c.swing) {
            assert(c.power >= 0 && c.power <= 1 && std::abs(c.spin) <= 1);
            assert(std::abs(c.aimX) <= 1 && c.aimZ * sign < 0 && std::abs(c.aimZ) <= 1);
            return {cpu.style(), cpu.stroke(), c, cpu.returnLane(), s.tick};
        }
    }
    assert(false && "missing counter");
    return {};
}

struct Counts {
    int n{}, loops{}, pressed{}, body{}, left{}, right{};
    double width{}, pressureWidth{};
};

int main() {
    Counts styles[3]{};
    int open = 0, set = 0, stretched = 0, behind = 0;
    for (unsigned seed = 1; seed <= 384; ++seed) {
        const auto a = exchange(seed, 5.5, .20);
        Opponent other(seed, Skill::club);
        other.changeEnds();
        assert(other.style() == a.style);
        other.reset(seed, Skill::elite);
        assert(other.style() == a.style);
        const auto b = exchange(seed, 5.5, .20, {}, 0, true);
        const auto mirror = exchange(seed, 5.5, .20, {}, 0, false, 1);
        assert(a.style == b.style && a.style == mirror.style && a.tick == b.tick);
        assert(a.stroke == mirror.stroke && a.tick == mirror.tick && a.lane == -mirror.lane);
        assert(a.command.aimX == -mirror.command.aimX && a.command.aimZ == -mirror.command.aimZ);
        assert(a.command.spin == mirror.command.spin && a.command.power == mirror.command.power);
        assert(a.stroke == Stroke::block || a.stroke == Stroke::loop);
        auto& r = styles[int(a.style)];
        ++r.n;
        r.loops += a.stroke == Stroke::loop;
        r.pressed += b.stroke == Stroke::loop;
        r.width += std::abs(a.lane);
        r.pressureWidth += std::abs(b.lane);
        r.body += std::abs(a.lane) < .14f;
        r.left += a.lane < -.20f;
        r.right += a.lane > .20f;
        open += exchange(seed, 5.5, .20, {.42}).lane < -.20f;
        // The receiver is at centre at the last visible tick in both runs.
        // Only the delayed approach differs. A hidden change must have no effect.
        const unsigned seen = a.tick - profile(Skill::advanced).latencyTicks;
        const auto left = exchange(seed, 5.5, .20, {0, -1.3, seen});
        const auto right = exchange(seed, 5.5, .20, {0, 1.3, seen});
        const auto hidden = exchange(seed, 5.5, .20, {0, 1.3, seen, true});
        behind += left.lane > .20f && right.lane < -.20f;
        assert(right.tick == hidden.tick && right.stroke == hidden.stroke);
        assert(right.lane == hidden.lane && right.command.aimX == hidden.command.aimX);
        assert(exchange(seed, 3.5, .15).stroke == Stroke::push);
        assert(exchange(seed, 7., .15).stroke == Stroke::block);
        assert(exchange(seed, 3., .33).stroke != Stroke::smash);
        set += exchange(seed, 3.5, .4).stroke == Stroke::smash;
        stretched += exchange(seed, 3.5, .4, {}, .5).stroke == Stroke::smash;
    }
    for (int i : {0,1,2}) {
        const auto& r = styles[i];
        std::printf("Style %d: %d/%d loops (%d at 9-all), %.3f m width (%.3f at 9-all), "
                    "left/body/right %d/%d/%d\n", i, r.loops, r.n, r.pressed, r.width/r.n,
                    r.pressureWidth/r.n, r.left, r.body, r.right);
        assert(r.n >= 80 && r.left > 15 && r.right > 15 && r.body > 5);
        assert(r.pressed < r.loops && r.pressureWidth < r.width);
    }
    std::printf("Open court %d/384, behind movement %d/384, high-ball smashes set %d/384 vs stretched %d/384\n",
                open, behind, set, stretched);
    assert(open >= 250 && set >= 120 && stretched < set / 2);
    assert(behind >= 240);
    for (int i : {0,1}) {
        const auto& a = styles[i];
        const auto& b = styles[i+1];
        assert(a.loops * b.n < b.loops * a.n);
        assert(a.width * b.n < b.width * a.n);
    }
}
