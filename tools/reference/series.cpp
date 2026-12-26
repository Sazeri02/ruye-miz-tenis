// Native twin of pair.mjs for testing historical controller snapshots.
// The controller compiled into this probe is used at both ends.
#include "engine/engine.hpp"
#include "ai/opponent.hpp"
#include <cstdio>

using namespace tt;

bool match_series(unsigned seed, int level) {
    engine::Components world;
    Snapshot s{};
    engine::initialize(s, world, seed);
    ai::Opponent near(seed * 881, ai::Skill(level), 0);
    std::printf("{\"seed\":%u,\"level\":%d,\"result\":[",seed,level);
    bool open=false, first=true, first_event=true;
    while (s.phase!=Phase::match && s.tick<200000) {
        Events packet{};
        if (!engine::tick(s,world,near.step(s),packet)) return false;
        for (int i=0; i<packet.count; ++i) {
            const auto& e=packet.items[i];
            if (e.kind==Kind::serve) {
                if (open) return false;
                std::printf("%s{\"server\":%d,\"start\":%u,\"events\":[",first?"":",",e.side,e.tick);
                open=true;
                first=false;
                first_event=true;
            } else if (e.kind==Kind::point || e.kind==Kind::let) {
                if (!open) return false;
                std::printf("],\"decision\":%u,\"winner\":",e.tick);
                if (e.kind==Kind::let) std::printf("null}");
                else std::printf("%d}",e.side);
                open=false;
            } else if (e.kind<=Kind::floor) {
                if (!open) return false;
                std::printf("%s{\"tick\":%u,\"side\":%d,\"kind\":%d,\"x\":%.17g,\"y\":%.17g,\"z\":%.17g,\"speed\":%.17g}",
                    first_event?"":",",e.tick,e.side,int(e.kind),e.position.x,e.position.y,e.position.z,e.speed);
                first_event=false;
            }
        }
    }
    std::printf("],\"ticks\":%u}\n",s.tick);
    return !open && !first && s.phase==Phase::match;
}

int main() {
    static_assert(engine::Features==31);
    for (int level=0; level<3; ++level)
        for (unsigned seed=1; seed<=8; ++seed)
            if (!match_series(seed,level)) return 1;
}
