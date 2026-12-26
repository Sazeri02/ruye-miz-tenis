// Optional production integration probe. Requires engine, biomechanics,
// paddle, match and ball alongside the AI module.
#include "engine/engine.hpp"
#include <cassert>
#include <cstdio>

using namespace tt;
int main() {
    int legal = 0, serves = 0, swings = 0, distinct = 0, strikes = 0, net = 0, returns = 0;
    bool times[256]{};
    for (unsigned seed = 0; seed < 512; ++seed) {
        engine::Components world;
        Snapshot s{};
        engine::initialize(s,world,seed);
        const int server = s.server;
        bool landed = false, fault = false, hit = false, returned = false;
        for (unsigned tick = 1; tick <= 900; ++tick) {
            InputCommand input{};
            if (tick == 1 && server == 0) {
                input.power = .5;
                input.serve = true;
                input.aimX = (int(seed) - 256) / 360.;
            }
            Events events{};
            assert(engine::tick(s,world,input,events) && s.tick == tick);
            if (world.command[1].serve) {
                assert(server == 1 && tick < 256);
                ++serves;
                if (!times[tick]) ++distinct;
                times[tick] = true;
            }
            if (!server && world.command[1].swing) ++swings;
            for (int i = 0; i < events.count; ++i) {
                const auto& e = events.items[i];
                if (e.kind == Kind::net && !landed) fault = true;
                if (e.kind == Kind::table && e.side != server) landed = true;
                if (e.kind == Kind::paddle && e.side != server && !server) {
                    ++strikes;
                    hit = true;
                }
                if (hit && e.kind == Kind::table && e.side == server) returned = true;
            }
            if (s.phase == Phase::point || s.phase == Phase::game) break;
        }
        returns += returned;
        if (server == 1) {
            legal += landed && !fault;
            net += fault;
        }
    }
    assert(serves == 256 && legal >= 240 && distinct >= 40);
    assert(swings >= 220 && strikes >= 210 && returns >= 190);
    std::printf("Engine: %d CPU serves, %d clean second bounces, %d nets, %d release ticks. Human feeds: %d CPU swings, %d paddle contacts, %d returned to table\n",
                serves,legal,net,distinct,swings,strikes,returns);
}
