// Integration with department 04. No direct assignment to roots after setup.
#include "ai/opponent.hpp"
#include "biomech/locomotion.hpp"
#include <cassert>
#include <cstdio>

using namespace tt;
using namespace tt::ai;

int main() {
    int runs = 0, settled = 0;
    double maxOverrun = 0, finalError = 0;
    for (int side : {0,1})
    for (int skill : {0,1,2})
    for (double displacement : {-1.25,-.8,-.35,.35,.8,1.25})
    for (double depth : {1.65,1.96,2.45}) {
        Snapshot s{};
        const double sign = side ? -1 : 1;
        auto& player = s.players[side];
        player.position = {displacement,0,depth*sign};
        s.server = 1-side;
        Opponent cpu(134, Skill(skill),side);
        biomech::Motion motion{};
        for (; s.tick < Hz; ++s.tick) {
            auto c = cpu.step(s);
            assert(!c.swing && !c.serve);
            biomech::step(motion,player,side,c);
            maxOverrun = std::max(maxOverrun, -std::copysign(1.,displacement)*player.position.x);
        }
        ++runs;
        const double error = std::hypot(player.position.x,player.position.z-1.96*sign);
        finalError += error;
        if (error < .05 && std::hypot(motion.velocity.x,motion.velocity.z) < .15) ++settled;
    }
    assert(settled == runs && maxOverrun < .02 && finalError/runs < .025);
    std::printf("Settled by 1 s: %d/%d. Peak lateral overshoot %.3f m. Mean final error %.3f m\n",
                settled,runs,maxOverrun,finalError/runs);
}
