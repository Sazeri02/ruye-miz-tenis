#include "ai/opponent.hpp"
#include <cassert>
#include <cmath>
#include <cstdio>
#include <limits>

using namespace tt;
using namespace tt::ai;

static void invalidSamples() {
    Snapshot s{};
    s.server = 1;
    s.players[1].position.z = -1.96;
    Opponent receiver(93);
    int serves = 0;
    for (unsigned i = 0; i < 700; ++i) {
        s.tick = i;
        if (i == 280 || i == 512) continue;
        serves += receiver.step(s).serve;
    }
    assert(serves == 1);

    s.phase = Phase::rally;
    int recovered = 0;
    for (int j = 0; j < 120; ++j) {
        ++s.tick;
        s.players[1].position.x = j == 10 ? std::numeric_limits<double>::infinity() : .6;
        const auto cmd = receiver.step(s);
        assert(std::isfinite(cmd.moveX) && std::isfinite(cmd.moveZ));
        if (j == 10) assert(!cmd.moveX && !cmd.moveZ && !cmd.swing);
        if (j > 10 && cmd.moveX < 0) ++recovered;
    }
    assert(recovered == 109);

    receiver.reset(93);
    s.players[1].position.x = 0;
    int swings = 0;
    for (int j = 0; j < 180; ++j) {
        ++s.tick;
        const double t = j * Dt;
        const double b = std::max(0., t - .35);
        const double height = b ? .78 + b*(2.3-4.905*b) : 1.1 + t*(.8-4.905*t);
        s.ball.position = {t, height, 1.65 - 7*t + .56*b};
        if (j == 26 || j == 47) s.ball.position.x = std::numeric_limits<double>::quiet_NaN();
        s.players[0].position.x = std::numeric_limits<double>::quiet_NaN();
        const auto cmd = receiver.step(s);
        assert(std::isfinite(cmd.aimX) && std::isfinite(cmd.aimZ));
        swings += cmd.swing;
    }
    assert(swings == 1);
    std::puts("Skipped ticks: one serve. Invalid root: 109/109 recovered. Occluded feed: one swing.");
}

int main() {
    invalidSamples();
    int trials = 0, returns = 0, duplicates = 0;
    for (int preset = 0; preset < 3; ++preset)
    for (int hole = 15; hole < 125; ++hole)
    for (int lost : {1,2,3}) {
        ++trials;
        Opponent cpu(7991,Skill(preset),0);
        Snapshot s{};
        s.phase = Phase::rally;
        s.players[0].position.z = 1.96;
        int swings = 0;
        for (int tick = 0; tick < 180; ++tick) {
            if (tick >= hole && tick < hole+lost) continue;
            const double t = tick * Dt;
            const double b = std::max(0.,t-.35);
            s.tick = tick;
            s.ball.position = {.25*t, b ? .78+b*(2.3-4.905*b) : 1.1+t*(.8-4.905*t),
                               -1.65+7*t-.56*b};
            auto c = cpu.step(s);
            if (c.swing) ++swings;
        }
        returns += swings == 1;
        duplicates += swings > 1;
    }
    assert(returns == trials && duplicates == 0);
    std::printf("%d/%d interrupted flights returned once, %d duplicate commands\n",
                returns,trials,duplicates);
}
