// Compare the tactical half chosen at commitment with the first real
// receiver-side landing. Yaw input itself need not point at that half.
#include "engine/engine.hpp"
#include "ai/opponent.hpp"
#include <cassert>
#include <cmath>
#include <cstdio>

using namespace tt;

int main() {
    for (int level : {0,1,2}) {
        int aimed = 0, landed = 0, correct = 0, left = 0;
        double error = 0;
        for (unsigned seed = 1; seed < 512; seed += 2) {
            Snapshot state{};
            engine::Components world;
            engine::initialize(state,world,seed);
            ai::Opponent receiver(9187*seed, ai::Skill(level),0);
            double lane = 0;
            bool struck = false, done = false;
            while (!done && state.tick < 900 && (state.phase == Phase::rally || state.phase == Phase::ready)) {
                auto input = receiver.step(state);
                if (input.swing) {
                    lane = receiver.returnLane();
                    aimed += std::abs(lane) > .1;
                }
                Events events{};
                bool accepted = engine::tick(state,world,input,events);
                assert(accepted);
                for (int i = 0; i < events.count; ++i) {
                    const auto& e = events.items[i];
                    if (!e.side && e.kind == Kind::paddle) struck = true;
                    if (struck && e.side && e.kind == Kind::table) {
                        if (std::abs(lane) > .1) {
                            ++landed;
                            left += lane < 0;
                            correct += lane * e.position.x > 0;
                            error += std::abs(lane - e.position.x);
                        }
                        done = true;
                    }
                }
            }
        }
        assert(aimed >= 170 && landed >= 140 && left >= 50 && landed - left >= 50);
        assert(correct * 10 >= landed * 9 && error/landed < .30);
        std::printf("L%d: %d aimed, %d landed, %d correct half, %d left targets, mean error %.3f m\n",
                    level,aimed,landed,correct,left,error/landed);
    }
}
