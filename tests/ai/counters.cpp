// Matched third balls through the production engine. The near pilot watches
// the scripted serve from a fixed stance. All three tiers see the exact
// same advanced reply, then play exclusively through InputCommand.
#include "engine/engine.hpp"
#include "ai/opponent.hpp"
#include <cassert>
#include <cstdio>
#include <string_view>

using namespace tt;
using namespace tt::ai;

struct Opening {
    const char* name;
    double power, depth, width, spin;
};

struct Results {
    int received{}, swings{}, contacts{}, clean{}, faults{}, own{};
};

static void play(unsigned seed, Opening serve, Skill skill, Vec3& reply, Results& stats) {
    Snapshot state{};
    engine::Components world;
    engine::initialize(state,world,2*seed);
    Opponent pilot(seed*9929,skill,0);
    bool incoming = false, bounced = false, hit = false, clipped = false;
    for (int tick = 0; tick < 960; ++tick) {
        InputCommand command{};
        if (!tick) {
            command.serve = true;
            command.power = serve.power;
            command.aimZ = serve.depth;
            command.aimX = (int(seed%3)-1) * serve.width;
            command.spin = (int(seed/3%3)-1) * serve.spin;
        } else {
            const auto observed = pilot.step(state);
            if (incoming) command = observed;
        }
        stats.swings += command.swing;
        Events events{};
        assert(engine::tick(state,world,command,events));
        for (int i = 0; i < events.count; ++i) {
            const auto& event = events.items[i];
            if (hit && event.kind == Kind::paddle) return;
            if (event.kind == Kind::paddle && event.side == 1 && !incoming) {
                incoming = true;
                if (skill == Skill::club) reply = event.position;
                else assert(event.position.x == reply.x && event.position.y == reply.y &&
                            event.position.z == reply.z);
            } else if (event.kind == Kind::table && hit) {
                if (event.side == 1 && event.position.y > .76) {
                    stats.clean += !clipped;
                    return;
                }
                stats.own += event.side == 0;
            } else if (event.kind == Kind::table && incoming && !bounced && !event.side) {
                bounced = true;
                ++stats.received;
            } else if (event.kind == Kind::paddle && incoming && !event.side && !hit) {
                assert(bounced);
                hit = true;
                ++stats.contacts;
            } else if (event.kind == Kind::net) {
                if (!hit) return;
                clipped = true;
            } else if (event.kind == Kind::point || event.kind == Kind::let) {
                // Clips can still land legally. Only count a post-contact
                // loss awarded by the umpire before a legal return.
                stats.faults += hit && event.kind == Kind::point && event.side == 1;
                return;
            }
        }
    }
    assert(false && "opening did not terminate");
}

int main(int argc, char** argv) {
    const bool holdout = argc == 2 && std::string_view(argv[1]) == "--holdout";
    const unsigned first = holdout ? 512 : 0;
    const unsigned trials = holdout ? 256 : 128;
    int clean[3]{}, faults[3]{};
    const Opening openings[]{
        {"neutral", .55, 0, 0, 0},
        {"varied", .55, 0, .42, .35},
        {"short", .17, .88, .75, 1.}
    };
    for (const auto serve : openings) {
        Results stats[3]{};
        for (unsigned seed = first; seed < first + trials; ++seed) {
            Vec3 reply{};
            for (int level : {0,1,2}) play(seed,serve,Skill(level),reply,stats[level]);
        }
        for (int level : {0,1,2}) {
            const auto& r = stats[level];
            std::printf("Opening %s L%d: %d feeds, %d swings, %d hits, %d clean, "
                        "%d losses after contact, %d own\n",
                        serve.name,level,r.received,r.swings,r.contacts,r.clean,r.faults,r.own);
            assert(r.received >= trials*.92 && r.contacts >= r.received*.9);
            assert(r.clean >= r.received * (serve.width == 0 ? .85 : .55));
            assert(r.own <= trials*.05);
            assert(r.clean + r.faults <= r.contacts);
            clean[level] += r.clean;
            faults[level] += r.faults;
        }
    }
    assert(clean[0] < clean[1] && clean[1] < clean[2]);
    assert(faults[0] > faults[1] && faults[1] > faults[2]);
}
