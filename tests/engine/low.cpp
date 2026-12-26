#include "engine/engine.hpp"
#include <cassert>
#include <cstdio>

using namespace tt;

int main() {
#if defined(TT_ENGINE_MATCH) && defined(TT_ENGINE_MOVEMENT) && defined(TT_ENGINE_CPU)
    // The two bots issue normal public commands. Only count the first
    // surface after each live return. No credit for clips or dead balls.
    struct Results {
        int attempts{}, clean{}, net{}, shortBall{}, missed{};
    } band[2]{};
    for (unsigned seed=1; seed<=12; ++seed) {
        ai::Opponent pilot(seed*881, ai::Skill::advanced, 0);
        engine::Components world;
        Snapshot s;
        engine::initialize(s, world, seed);
        Results* pending = nullptr;
        int side = -1;
        while (s.phase != Phase::match) {
            assert(s.tick < 200000);
            Events events{};
            const auto approach = s.ball.position.y;
            assert(engine::tick(s, world, pilot.step(s), events));
            for (int i=0; i<events.count; ++i) {
                const auto& event = events.items[i];
                if (event.kind == Kind::paddle) {
                    if (pending) ++pending->missed;
                    pending = nullptr;
                    if (s.tick - world.releaseTick <= 103 || s.phase != Phase::rally) continue;
                    pending = &band[approach < 1 ? 0 : 1];
                    ++pending->attempts;
                    side = event.side;
                } else if (pending) {
                    if (event.kind == Kind::table) {
                        if (event.side == side) ++pending->shortBall;
                        else ++pending->clean;
                    } else if (event.kind == Kind::net) ++pending->net;
                    else if (event.kind == Kind::floor || event.kind == Kind::point ||
                             event.kind == Kind::let) ++pending->missed;
                    else continue;
                    pending = nullptr;
                }
            }
        }
    }
    for (const auto& b : band) {
        assert(b.clean + b.net + b.shortBall + b.missed == b.attempts);
        std::printf("returns %s: %d/%d clean, %d net, %d short, %d missed\n",
                    &b == &band[0] ? "below 1 m" : "at or above 1 m",
                    b.clean, b.attempts, b.net, b.shortBall, b.missed);
    }
    assert(band[0].attempts >= 100 && band[0].clean*2 >= band[0].attempts);
    assert(band[1].attempts >= 100 && band[1].clean*2 >= band[1].attempts);
#endif
}
