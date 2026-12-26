#include "engine/engine.hpp"
#include <cassert>
#include <cstdio>
using namespace tt;
int main() {
#ifdef TT_ENGINE_MATCH
    // Fix only the human commands and starting stance. Trigger from a
    // visible crossing on the descent, then vary timing at both ends.
    int attempted = 0, struck = 0, clean = 0;
    for (int side : {0,1}) for (double spin : {-1.,0.,1.})
    for (double aim : {-.6,0.,.6}) for (int after : {5,7,9,11,13}) {
        const double sign = side ? -1 : 1;
        Snapshot s;
        engine::Components c;
        engine::initialize(s, c, 1-side);
        auto& receiver = s.players[side];
        receiver.position.z = sign*1.55;
        receiver.paddle.z = sign*1.20;
        ++attempted;
        bool hit = false, done = false;
        int trigger = 0;
        for (int t = 1; t <= 700 && !done; ++t) {
            c.command[1-side] = {0,0,0,-sign*.88,.166,spin,false,t == 1};
            if (!trigger && sign*s.ball.position.z > .55 && s.ball.velocity.y < 0)
                trigger = t + after;
            c.command[side] = {0,0,sign*aim,-sign*.32,1,-1,t == trigger,false};
            const auto previous = s;
            ++s.tick;
            Events events{};
            assert(engine::rally(previous,s,c,events));
            for (int i = 0; i < events.count; ++i) {
                const auto& e = events.items[i];
                if (e.kind == Kind::paddle && e.side == side && !hit) {
                    ++struck;
                    hit = true;
                }
                if (hit && e.kind == Kind::table) {
                    if (e.side != side) ++clean;
                    done = true;
                }
                if (e.kind == Kind::net || e.kind == Kind::point) done = true;
            }
        }
    }
    std::printf("slice: %d/%d struck, %d clean first landings\n", struck, attempted, clean);
    assert(attempted == 90 && struck == attempted && clean >= 80);
#endif
}
