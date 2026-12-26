#include <string>
#include "engine/engine.hpp"
#include "ai/opponent.hpp"
#include <cstdio>
#include <cstdlib>

int main(int argc, char** argv) {
    using namespace tt;
    if (argc != 3) return 2;
    const unsigned seed = std::stoul(argv[1]);
    const int skill = std::stoi(argv[2]);
    if (skill < 0 || skill > 2) return 2;
    Snapshot s{};
    engine::Components world;
    engine::initialize(s,world,seed);
    ai::Opponent pilot(seed*881,ai::Skill(skill),0);
    while (s.phase != Phase::match && s.tick < 200000) {
        auto c = pilot.step(s);
        Events events{};
        double row[]{c.moveX,c.moveZ,c.aimX,c.aimZ,c.power,c.spin,double(c.swing),double(c.serve)};
        if (std::fwrite(row,sizeof(double),8,stdout) != 8) return 2;
        if (!engine::tick(s,world,c,events)) {
            std::fprintf(stderr,"seed %u skill %d rejected tick %u\n",seed,skill,s.tick+1);
            return 1;
        }
    }
    return s.phase == Phase::match ? 0 : 1;
}
