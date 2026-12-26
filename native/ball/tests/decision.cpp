// Optional offline probe for an integrated native build. Cross-check
// each replay against public Wasm events before using the internal clock.
#include "engine/engine.hpp"
#include <cstdio>
#include <string_view>

// Compare held and swapped lateral aim after the first pose is already
// committed. No change to movement, lead, power or the incoming ball.
static bool follow(tt::Snapshot state, tt::engine::Components c, double aim) {
    c.stroke[1].command.aimX = aim;
    unsigned impact = 0;
    tt::Vec3 velocity{};
    int outcome = 0;
    for (int t=0; t<480 && !outcome; ++t) {
        tt::Events events{};
        if (!tt::engine::tick(state,c,{},events)) return false;
        for (int j=0; j<events.count && !outcome; ++j) {
            const auto& e = events.items[j];
            if (e.kind==tt::Kind::paddle && e.side && !impact) {
                impact = state.tick;
                velocity = state.ball.velocity;
            } else if (impact && e.kind==tt::Kind::table) outcome = e.side ? 2 : 1;
            else if (impact && e.kind==tt::Kind::net) outcome = 3;
            else if (impact && e.kind==tt::Kind::floor) outcome = 4;
            else if (e.kind==tt::Kind::point || e.kind==tt::Kind::let) outcome = 5;
        }
    }
    std::printf(" %u %d %.17g %.17g %.17g",impact,outcome,velocity.x,velocity.y,velocity.z);
    return outcome!=0;
}

int main(int argc, char** argv) {
    const bool swap = argc==2 && std::string_view(argv[1])=="--aim";
    if (argc!=1 && !swap) return 1;
    static_assert((tt::engine::Features&31)==31,"Integrated engine required");
    unsigned seed;
    tt::InputCommand command{};
    int fields;
    while ((fields = std::scanf("%u%lf%lf%lf%lf",&seed,&command.aimX,&command.aimZ,
                                 &command.power,&command.spin))!=EOF) {
        if (fields!=5) return 2;
        double alternate{};
        if (swap && std::scanf("%lf",&alternate)!=1) return 2;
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
                if (swap) {
                    if (!c.stroke[1].age || c.stroke[1].command.aimX!=stroke.aimX) return 3;
                    std::printf("%d",decision);
                    if (!follow(state,c,stroke.aimX) || !follow(state,c,alternate)) return 4;
                    std::puts("");
                    break;
                }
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
        if (swap) {
            if (!decision) return 5;
            continue;
        }
        // Engine advances the tick number before the AI reads the previous
        // snapshot. At swing tick d the latest visible position is d-L-1.
        const int latency = tt::ai::profile(tt::ai::Skill::advanced).latencyTicks;
        std::printf("%d %d %.17g %d %d %.17g %.17g %.17g %.17g\n",receive,impact,height,
                    decision,latency,stroke.spin,stroke.power,stroke.aimX,stroke.aimZ);
    }
}
