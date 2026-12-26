#include "engine/engine.hpp"
#include <cassert>
#include <cmath>
#include <cstdio>

using namespace tt;

int main() {
    int shortCount = 0, deepCount = 0, aimed = 0, correct = 0, served = 0, leftCount = 0;
    int elbow = 0, wide = 0;
    double shortTotal = 0, deepTotal = 0, error = 0, left = 0, right = 0;
    for (unsigned seed = 1; seed < 1024; seed += 2) {
        engine::Components world;
        Snapshot s{};
        engine::initialize(s,world,seed);
        InputCommand plan{};
        for (int i = 0; i < 870; ++i) {
            Events e{};
            bool accepted = engine::tick(s,world,{},e);
            assert(accepted);
            if (world.command[1].serve) {
                ++served;
                plan = world.command[1];
            }
            bool landed = false;
            for (int j = 0; j < e.count; ++j) {
                auto hit = e.items[j];
                if (hit.kind != Kind::table || hit.side != 0) continue;
                landed = true;
                elbow += std::abs(hit.position.x) < .20;
                wide += std::abs(hit.position.x) >= .50;
                if (std::abs(plan.aimZ) < .5) {
                    ++shortCount;
                    shortTotal += hit.position.z;
                } else {
                    ++deepCount;
                    deepTotal += hit.position.z;
                }
                if (std::abs(plan.aimX) > .2) {
                    ++aimed;
                    correct += plan.aimX * hit.position.x > 0;
                    error += std::abs(plan.aimX*.76 - hit.position.x);
                    if (plan.aimX < 0) {
                        left += hit.position.x;
                        ++leftCount;
                    } else right += hit.position.x;
                }
            }
            if (landed || s.phase == Phase::point) break;
        }
    }
    assert(served == 512 && aimed >= 500 && correct == aimed);
    std::printf("Centred receiver: %d serves inside 20 cm, %d outside 50 cm\n",elbow,wide);
    assert(elbow >= 20 && wide >= 50);
    assert(leftCount > 0 && leftCount < aimed && error/aimed < .08);
    assert(shortCount > 100 && deepCount > 100);
    assert(deepTotal / deepCount - shortTotal / shortCount > .10);
    std::printf("%d services: %d short %.3f m, %d deep %.3f m, %d/%d targeted sides, "
                "x error %.3f m, left %.3f m, right %.3f m\n",
                served,shortCount,shortTotal/shortCount,deepCount,deepTotal/deepCount,
                correct,aimed,error/aimed,left/leftCount,right/(aimed-leftCount));
}
