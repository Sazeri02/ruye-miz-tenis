// Anonymous phase-midpoint stress case from docs/reference/calibration.md.
// All trajectories and placements are synthetic. Timing uncertainty in the
// observations precludes inferring a real racket speed or exact impact.
#include "ai/opponent.hpp"
#include "biomech/locomotion.hpp"
#include <array>
#include <cassert>
#include <cmath>
#include <cstdio>

using namespace tt;
using namespace tt::ai;

struct Results {
    int planned{}, met{}, balanced{}, crosses{};
    double meanError{}, minimumBalance{1}, maxDepth{};
};
static void exchange(unsigned seed, int direction, Skill level, Results& r) {
    Snapshot s{};
    s.phase = Phase::rally;
    Opponent cpu[]{Opponent(seed,level,0),Opponent(seed+931,level,1)};
    biomech::Motion motion[2]{};
    for (int k : {0,1}) s.players[k].position.z = k ? -1.96 : 1.96;
    const int ticks[]{163,101,115};
    const double lateral[]{.13,.48,-.46,-.6};
    double height = .27;
    for (int i = 0; i < 3; ++i) {
        int receiver = i%2;
        double sign = receiver ? -1 : 1;
        double duration = ticks[i]*Dt, bounce = .72*duration;
        double lift = (.02-height)/bounce + 4.905*bounce;
        double rebound = .88*(9.81*bounce-lift);
        int swing = -1;
        for (int frame = 0; frame <= ticks[i]; ++frame) {
            if (i && frame == 0) continue;
            ++s.tick;
            const double t = frame*Dt;
            const double b = std::max(0.,t-bounce);
            const double u = (t-.13*b)/(duration-.13*(duration-bounce));
            const double y = b ? .02+b*(rebound-4.905*b) : height+t*(lift-4.905*t);
            s.ball.position = {direction*(lateral[i]+u*(lateral[i+1]-lateral[i])),.76+y,sign*(u-.5)*3.12};
            for (int k : {0,1}) {
                auto c = cpu[k].step(s);
                if (c.swing && k == receiver) {
                    assert(swing == -1);
                    swing = frame;
                }
                biomech::step(motion[k],s.players[k],k,c,frame==(i ? 1 : 0) && k==receiver);
                if (motion[k].gait == biomech::Gait::crossover) ++r.crosses;
                r.maxDepth = std::max(r.maxDepth,std::abs(s.players[k].position.z));
            }
        }
        if (swing >= 0) {
            ++r.planned;
            int error = std::abs(ticks[i] - swing - 18);
            r.meanError += error;
            if (error <= 8 && biomech::reach(motion[receiver],s.players[receiver],receiver,s.ball.position).reachable)
                ++r.met;
        }
        const auto balance = motion[receiver].balance;
        r.minimumBalance = std::min(r.minimumBalance, balance);
        r.balanced += balance >= .75;
        height = s.ball.position.y - .76;
    }
}
int main() {
    for (int level : {0,1,2}) {
        Results r{};
        for (unsigned seed = 1; seed <= 100; ++seed)
            for (int sign : {-1,1}) exchange(seed*8317,sign,Skill(level),r);
        assert(r.planned == 600 && r.met >= (level ? 580 : 400));
        assert(r.balanced >= 380);
        std::printf("level %d swings %d/600 timed reaches %d balance>=.75 %d crossover ticks %d max depth %.3f min balance %.3f mean error %.2f ticks\n",
                    level,r.planned,r.met,r.balanced,r.crosses,r.maxDepth,r.minimumBalance,r.meanError/r.planned);
    }
}
