#include "engine/engine.hpp"
#include "ai/opponent.hpp"
#include <cassert>
#include <cstdio>

using namespace tt;
int main() {
    for (int level = 0; level < 3; ++level) {
        int swings = 0, returns = 0, late = 0;
        int contacts = 0;
        double error = 0;
        for (unsigned seed = 1; seed < 512; seed += 2) {
            ai::Opponent receiver(9187*seed, ai::Skill(level),0);
            Snapshot s{};
            engine::Components world;
            engine::initialize(s,world,seed);
            bool struck = false, finished = false;
            while (!finished && s.tick < 900 && s.phase != Phase::point) {
                auto input = receiver.step(s);
                if (input.swing) ++swings;
                Events events{};
                bool accepted = engine::tick(s,world,input,events);
                assert(accepted);
                for (int i = 0; i < events.count; ++i) {
                    const auto& e = events.items[i];
                    if (!e.side && e.kind == Kind::paddle && !struck) {
                        struck = true;
                        ++contacts;
                        error += std::abs(e.position.z-1.56);
                        late += e.position.z > 1.70;
                    }
                    if (e.side && e.kind == Kind::table && struck) {
                        ++returns;
                        finished = true;
                    }
                }
                if (struck && s.ball.position.z < -1.38) break;
            }
        }
        assert(contacts >= 245 && swings == 256);
        assert(returns > 190 && late < 20 && error / contacts < .080);
        std::printf("Receive %d: %d swings, %d returns, %d beyond 1.70 m, mean depth error %.3f m\n",
                    level, swings, returns, late, error / contacts);
    }
}
