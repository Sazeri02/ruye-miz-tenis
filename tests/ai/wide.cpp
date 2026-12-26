// Synthetic wide returns. Compare contact timing to the actual location at
// stroke completion, including the athlete's computed reach ellipsoid.
#include "ai/opponent.hpp"
#include "biomech/locomotion.hpp"
#include <cassert>
#include <cstdio>
using namespace tt;
using namespace tt::ai;
int main() {
    for(int level = 0; level < 3; ++level) {
        int met = 0, attempted = 0, steppedBack = 0, crosses = 0, count = 0;
        double maxZ = 0;
        for (int side : {0,1})
        for (int lateral : {-1,1})
        for (double width : {.79,.96,1.13,1.27})
        for (double duration : {.44,.49,.54,.59,.64})
        for (unsigned trial = 1; trial <= 6; ++trial) {
            ++count;
            Opponent cpu(trial*31337,Skill(level),side);
            Snapshot s{};
            const int sign = side ? -1 : 1;
            s.phase = Phase::rally;
            auto& player = s.players[side];
            player.position.z = sign*1.96;
            biomech::Motion motion{};
            double bounce = duration*.66;
            double lift = (.02-.53)/bounce + 4.905*bounce;
            double rebound = .88*(9.81*bounce-lift);
            int at = -1;
            bool crossed = false;
            for (int i = 0; i <= 190; ++i) {
                ++s.tick;
                const double t = i * Dt, b = std::max(0.,t-bounce);
                double u = (t-.13*b)/(duration-.13*(duration-bounce));
                const double y = b ? .02+b*(rebound-4.905*b) : .53+t*(lift-4.905*t);
                s.ball.position = {lateral*(-.72+(width+.72)*u),.76+y,sign*(u-.5)*3.12};
                const auto command = cpu.step(s);
                if (command.swing) { ++attempted; at = i+18; }
                biomech::step(motion,player,side,command,i==0);
                crossed |= motion.gait == biomech::Gait::crossover;
                maxZ = std::max(maxZ,sign*player.position.z);
                if (i == at) {
                    const auto reach = biomech::reach(motion,player,side,s.ball.position);
                    if (reach.reachable && sign*s.ball.position.z >= 1.35 && sign*s.ball.position.z <= 2.15) ++met;
                    steppedBack += sign*player.position.z >= 2.02;
                    break;
                }
            }
            crosses += crossed;
        }
        assert(attempted >= 450 && met >= 400);
        if (level) assert(steppedBack > 300 && crosses > 140);
        std::printf("L%d attempted %d/%d, reachable %d, retreated %d, crosses %d, maximum depth %.3f\n",
                    level,attempted,count,met,steppedBack,crosses,maxZ);
    }
}
