// A wide pickup followed by either a repeat or a switch. These are
// synthetic paths and tuning limits, not distances measured from video.
// Only the ball is scripted. The production movement solver owns the root.
#include "ai/opponent.hpp"
#include "biomech/locomotion.hpp"
#include <cassert>
#include <cstdio>

using namespace tt;
using namespace tt::ai;

struct Results {
    int runs{}, first{}, second{}, timed{};
    double overrun{}, offset{};
};

static void exchange(Results& r, Skill skill, int side, int wing, double width,
                     double rival, double reply, int outgoing, int incoming, unsigned seed) {
    Snapshot s{};
    s.phase = Phase::rally;
    const int sign = side ? -1 : 1;
    auto& player = s.players[side];
    player.position.z = sign * 1.96;
    s.players[1-side].position = {rival, 0, -sign * 1.96};
    biomech::Motion motion{};
    Opponent cpu(seed * 7919, skill, side);
    Opponent mirrored = cpu;
    mirrored.changeEnds();
    const int ticks[]{141, outgoing, incoming};
    const double targets[]{wing * width, rival, wing * reply};
    double x = -wing * .72, height = .53;
    double atStrike = 0, peak = 0;
    for (int leg = 0; leg < 3; ++leg) {
        const double duration = ticks[leg] * Dt;
        const double bounce = duration * (leg ? .72 : .66);
        const double lift = (.02 - height) / bounce + 4.905 * bounce;
        const double rebound = .88 * (9.81 * bounce - lift);
        const double span = duration - .13 * (duration - bounce);
        const double netTime = span * .5;
        assert(height + netTime * (lift - 4.905 * netTime) > .1725);
        assert(std::abs(x + bounce / span * (targets[leg] - x)) <= .7625);
        int swing = -1;
        for (int j = leg ? 1 : 0; j <= ticks[leg]; ++j) {
            ++s.tick;
            const double t = j * Dt, b = std::max(0., t - bounce);
            const double u = (t - .13 * b) / span;
            const double y = b ? .02 + b * (rebound - 4.905 * b) : height + t * (lift - 4.905 * t);
            s.ball.position = {x + u * (targets[leg] - x), .76 + y,
                               sign * (leg == 1 ? -1 : 1) * (u - .5) * 3.12};
            const auto c = cpu.step(s);
            // Rotate the observed court, including the moving root. Braking
            // and cover must change sign without shifting the swing tick.
            Snapshot other = s;
            other.server = 1 - s.server;
            for (int k : {0,1}) {
                const auto& p = s.players[k].position;
                other.players[1-k].position = {-p.x, p.y, -p.z};
            }
            other.ball.position.x *= -1;
            other.ball.position.z *= -1;
            const auto opposite = mirrored.step(other);
            assert(c.moveX == -opposite.moveX && c.moveZ == -opposite.moveZ && c.swing == opposite.swing);
            if (c.swing) {
                assert(leg != 1 && swing == -1);
                swing = j;
            }
            assert(c.moveX * c.moveX + c.moveZ * c.moveZ <= 1.000001);
            const bool split = (!leg && !j) || (leg == 2 && j == 1);
            biomech::step(motion, player, side, c, split);
            assert(biomech::valid(motion));
            if (leg == 1) peak = std::max(peak, wing * player.position.x);
        }
        x = targets[leg];
        height = s.ball.position.y - .76;
        const bool reached = swing >= 0 && biomech::reach(motion, player, side, s.ball.position).reachable;
        if (leg == 0) {
            r.first += reached;
            atStrike = peak = wing * player.position.x;
        } else if (leg == 1) {
            r.overrun += peak - atStrike;
            r.offset += std::abs(player.position.x);
        } else {
            r.second += reached;
            r.timed += reached && std::abs(swing + 18 - ticks[leg]) <= 8;
        }
    }
    ++r.runs;
}

int main() {
    for (int level : {0,1,2})
    for (int direction : {-1,1}) {
        Results r{};
        for (int side : {0,1})
        for (int wing : {-1,1})
        for (double width : {.80,1.04,1.20})
        for (double rival : {-.38,.38})
        for (double end : {.62,.78,.88})
        for (int outgoing : {101,130})
        for (int incoming : {96,115})
        for (unsigned seed : {1,2,3})
            exchange(r, Skill(level), side, wing, width, rival, direction * end, outgoing, incoming, seed);
        std::printf("L%d %s: %d/%d first, %d second, %d timed, mean overrun %.3f m, offset %.3f m\n",
                    level, direction < 0 ? "switch" : "repeat", r.first, r.runs, r.second,
                    r.timed, r.overrun / r.runs, r.offset / r.runs);
        const int timed[] = {550,740,840};
        assert(r.runs == 864 && r.first == r.runs && r.second >= 850 && r.timed >= timed[level]);
        assert(r.overrun / r.runs < .08 && r.offset / r.runs < .20);
    }
}
