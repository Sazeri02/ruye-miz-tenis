#include "ai/opponent.hpp"
#include <cassert>
#include <cmath>
#include <cstdio>

using namespace tt;
using namespace tt::ai;

struct Results { int agreed{}; double error{}; };

static Results exercise(Skill skill, bool alternate) {
    Results r{};
    for (int direction : {-1,1}) {
        Snapshot s{};
        Opponent cpu(0x51f7u,skill,0);
        s.server = 1;
        s.players[0].position.z = 1.96;
        for (int point = 0; point < 50; ++point) {
            const double x = .56*direction*(alternate && point%2 ? -1 : 1);
            s.phase = Phase::ready;
            InputCommand stance{};
            for (int i = 0; i < 24; ++i, ++s.tick) stance = cpu.step(s);
            // Evaluate the read before the next incoming ball is visible.
            if (point >= 10) {
                r.agreed += stance.moveX * x > 0;
                r.error += std::abs(cpu.placementBias()-x);
            }
            s.phase = Phase::rally;
            for (int i = 0; i < 145; ++i, ++s.tick) {
                const double t = i*Dt;
                const double b = std::max(0.,t-.35);
                const double y = b ? .78+b*(2.3-4.905*b) : 1.1+t*(.8-4.905*t);
                s.ball.position = {x,y,-1.65+7*t-.56*b};
                cpu.step(s);
            }
            const float prior = cpu.placementBias();
            cpu.changeEnds();
            assert(std::abs(cpu.placementBias()+prior) < 1e-5);
            cpu.changeEnds();
        }
    }
    return r;
}

int main() {
    for (int level : {0,1,2}) {
        auto a = exercise(Skill(level),true);
        auto b = exercise(Skill(level),false);
        assert(a.agreed == 80 && b.agreed == 80);
        assert(a.error / 80 < .05 && b.error / 80 < .05);
        std::printf("L%d alternating lanes %d/80, error %.3f m. Repeated lanes %d/80, error %.3f m\n",
                    level,a.agreed,a.error/80,b.agreed,b.error/80);
    }
}
