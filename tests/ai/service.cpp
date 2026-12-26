#include "ai/opponent.hpp"
#include <cassert>
#include <cstdio>

using namespace tt;
using namespace tt::ai;

int main() {
    int total = 0, wide = 0, shortCount = 0, top = 0, repeated = 0, distinct = 0;
    bool timing[300]{};
    for (int side : {0,1})
    for (int skill : {0,1,2})
    for (double rivalX : {-.48,.48}) {
        Opponent cpu(0x12345u, Skill(skill),side);
        Snapshot s{};
        s.server = side;
        s.players[1-side].position.x = rivalX;
        s.players[side].position.z = side ? -1.96 : 1.96;
        int last = 0;
        for (int point = 0; point < 100; ++point) {
            s.phase = Phase::ready;
            s.score[side] = point % 11;
            s.score[1-side] = point % 11;
            int served = 0;
            for (int i = 0; i < 300; ++i, ++s.tick) {
                auto c = cpu.step(s);
                if (!c.serve) continue;
                assert(c.power >= 0 && c.power <= 1);
                assert(c.aimZ * (side ? 1 : -1) > 0);
                const double drive = .55 * c.power + .38 * std::abs(c.aimZ);
                assert(drive > .07 && drive < .53);
                ++served;
                ++total;
                wide += rivalX * c.aimX < 0;
                shortCount += std::abs(c.aimZ) < .5;
                top += c.spin > 0;
                if (!timing[i]) ++distinct;
                timing[i] = true;
                int zone = (c.aimX > 0 ? 1 : 2) + (std::abs(c.aimZ) < .5 ? 2 : 0);
                repeated += zone == last;
                last = zone;
            }
            assert(served == 1);
            s.phase = Phase::point;
            cpu.step(s);
            ++s.tick;
        }
    }
    assert(total == 1200 && wide > 800 && wide < 1050);
    assert(distinct >= 40 && repeated < 200);
    assert(top > 300 && top < 800 && shortCount > 500 && shortCount < 850);
    std::printf("%d serves, %d to space, %d short, %d positive spin, %d consecutive same zone, %d start times\n",
                total,wide,shortCount,top,repeated,distinct);
}
