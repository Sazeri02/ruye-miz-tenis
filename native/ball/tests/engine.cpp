// Optional fixture for builds with Department 01's engine linked.
#include "ball/ball.hpp"
#include "engine/engine.hpp"
#include <cassert>
#include <cstdio>

int main() {
    tt::engine::Systems systems{};
    systems.contact = tt::ball::system;
    tt::Snapshot s{};
    tt::engine::reset(s,0);
    s.phase = tt::Phase::rally;
    s.ball = {{-0.35,1.03,1.6},{2.2,1.1,-13},{-230,40,0}};
    unsigned contactTick = 0;
    for (unsigned tick=1; tick<=75; ++tick) {
        tt::Events events{};
        assert(tt::engine::advance_tick(s,{},events,systems));
        assert(s.tick == tick);
        if (events.count) {
            assert(!contactTick && events.count == 1 && events.items[0].tick == tick);
            assert(events.items[0].kind == tt::Kind::table && events.items[0].side == 1);
            contactTick = tick;
        }
    }
    assert(contactTick && std::abs(s.ball.position.z + 1.555282558) < 1e-8);
    std::printf("Engine integration: one table contact at tick %u\n",contactTick);
}
