#include "ai/opponent.hpp"
#include <cassert>
#include <cstdio>
using namespace tt;
using namespace tt::ai;

static bool mirrored(const InputCommand& a, const InputCommand& b) {
    return a.moveX == -b.moveX && a.moveZ == -b.moveZ &&
           a.aimX == -b.aimX && a.aimZ == -b.aimZ &&
           a.power == b.power && a.spin == b.spin &&
           a.swing == b.swing && a.serve == b.serve;
}

int main() {
    for (int level : {0,1,2}) {
        int serve = 0, rally = 0;
        for (unsigned seed = 1; seed <= 120; ++seed) {
            Opponent a(seed,Skill(level),0), b(seed,Skill(level),1);
            Snapshot left{};
            left.players[0].position.z = 1.96;
            left.players[1].position.z = -1.96;
            left.players[1].position.x = (int(seed%3)-1)*.42;
            bool ready = true, exchange = true;
            int releases = 0, swings = 0;
            for (int i = 0; i < 400; ++i) {
                left.tick = unsigned(i);
                if (i >= 240) {
                    left.phase = Phase::rally;
                    const double t = (i-240)*Dt;
                    const double z = std::max(t-.35,0.);
                    const double y = z ? .78+z*(2.3-4.905*z) : 1.1+t*(.8-4.905*t);
                    left.ball.position = {(int(seed%5)-2)*.24,y,-1.65+7*t-.56*z};
                }
                Snapshot right = left;
                right.server = 1;
                for (int k : {0,1}) {
                    auto p = left.players[k].position;
                    right.players[1-k].position = {-p.x,p.y,-p.z};
                }
                auto p = left.ball.position;
                right.ball.position = {-p.x,p.y,-p.z};
                const auto lhs = a.step(left);
                const auto rhs = b.step(right);
                releases += lhs.serve;
                swings += lhs.swing;
                if (i < 240) ready &= mirrored(lhs,rhs);
                else exchange &= mirrored(lhs,rhs);
            }
            assert(releases == 1 && swings == 1);
            serve += ready;
            rally += exchange;
        }
        assert(serve == 120 && rally == 120);
        std::printf("L%d mirrored service %d/120, mirrored rally %d/120\n",level,serve,rally);
    }
}
