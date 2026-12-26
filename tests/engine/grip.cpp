#include "engine/engine.hpp"
#include <cassert>
#include <cmath>
#include <cstdio>

using namespace tt;

int main() {
#ifdef TT_ENGINE_MATCH
    // Review 7. A near-side swing at 547 was following a ball falling
    // behind the far baseline. Mirror the observation for the other end.
    for (int side : {0, 1}) {
        const double sign = side == 0 ? 1 : -1;
        Snapshot s;
        Events events;
        engine::Components c;
        engine::initialize(s, c, 1 - side);
        using match::Action;
        const auto server = c.rules.score().server;
        const auto receiver = match::other(server);
        const match::Toss serve{220, true, true, true, true, true, true, true, true};
        assert(c.rules.apply({1, Action::TossBall, server}).accepted());
        assert(c.rules.apply({96, Action::Strike, server, serve}).accepted());
        assert(c.rules.apply({125, Action::TopBounce, server}).accepted());
        assert(c.rules.apply({247, Action::TopBounce, receiver}).accepted());
        assert(c.rules.apply({404, Action::Strike, receiver}).accepted());
        s.tick = 546;
        s.phase = Phase::rally;
        s.ball = {{sign*.49, .37, -sign*2.63}, {sign*.27, -3.12, -sign*5.45}, {}};
        bool moved = false;
        for (unsigned t = 547; t <= 568; ++t) {
            const auto previous = s;
            ++s.tick;
            c.command[side] = {0, 0, 0, -.5*sign, .7, .1, t == 547, false};
            events = Events{};
            assert(engine::rally(previous, s, c, events));
            assert(events.count == 0 && s.phase == Phase::rally);
            const auto& p = s.players[side];
            const auto q = p.rotation;
            const double handY = p.paddle.y - .13*(1 - 2*(q.x*q.x + q.z*q.z));
            assert(handY > .75);
            if (std::abs(p.paddle.z - sign*1.57) > .04) moved = true;
        }
        assert(moved);
    }
    std::puts("grip: mirrored departing ball swings stay local through tick 568");
#else
    std::puts("grip: requires ball, paddle and match modules");
#endif
}
