// Optional offline probe for an integrated native build. Cross-check
// each replay against public Wasm events before using the internal clock.
#include "engine/engine.hpp"
#include <cstdio>

int main() {
    static_assert((tt::engine::Features&31)==31,"Integrated engine required");
    unsigned seed;
    tt::InputCommand command{};
    int fields;
    while ((fields = std::scanf("%u%lf%lf%lf%lf",&seed,&command.aimX,&command.aimZ,
                                 &command.power,&command.spin))!=EOF) {
        if (fields!=5) return 2;
        command.serve = true;
        tt::Snapshot state{};
        tt::engine::Components c;
        tt::engine::initialize(state,c,seed);
        int receive = 0, decision = 0, impact = 0;
        double height = 0;
        tt::InputCommand stroke{};
        for (int t=1; t<=600; ++t) {
            tt::Events events{};
            if (!tt::engine::tick(state,c,t==1 ? command : tt::InputCommand{},events))
                return 2;
            if (c.command[1].swing) {
                decision = t;
                stroke = c.command[1];
            }
            bool finished = false;
            for (int j=0; j<events.count; ++j) {
                const auto& e = events.items[j];
                if (e.kind==tt::Kind::table && e.side && !impact && !receive) receive = t;
                if (e.kind==tt::Kind::paddle && e.side && !impact) {
                    impact = t;
                    height = e.position.y;
                }
                if (e.kind==tt::Kind::point || e.kind==tt::Kind::let) finished = true;
            }
            if (impact || finished) break;
        }
        // Engine advances the tick number before the AI reads the previous
        // snapshot. At swing tick d the latest visible position is d-L-1.
        const int latency = tt::ai::profile(tt::ai::Skill::advanced).latencyTicks;
        std::printf("%d %d %.17g %d %d %.17g %.17g %.17g %.17g\n",receive,impact,height,
                    decision,latency,stroke.spin,stroke.power,stroke.aimX,stroke.aimZ);
    }
}
