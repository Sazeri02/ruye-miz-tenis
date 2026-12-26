#include "engine/engine.hpp"
#include <algorithm>
#include <cassert>
#include <cmath>
#include <cstdio>

using namespace tt;

int main() {
#if defined(TT_ENGINE_MATCH) && defined(TT_ENGINE_CPU) && defined(TT_ENGINE_MOVEMENT)
    unsigned ticks = 0, games = 0, points = 0, restores = 0;
    engine::Simulation restored;
    double maxReach = 0, minHeight = 2;
    for (unsigned seed = 0; seed < 16; ++seed) {
        Snapshot s;
        engine::Components c;
        engine::initialize(s, c, seed);
        Events events;
        unsigned rng = 123457u + seed;
        auto draw = [&]() {
            rng = rng*1664525u + 1013904223u;
            return (rng >> 8) / 16777216.;
        };
        InputCommand command;
        unsigned sincePoint = 0, wins = 0;
        while (s.phase != Phase::match) {
            const auto t = s.tick;
            assert(t < 160000 && sincePoint < 3500);
            if (t % 80 == 0)
                command = {draw()*2-1, draw()*2-1, draw()*2-1, draw()*2-1, draw(), draw()*2-1};
            command.serve = s.phase == Phase::ready && s.server == 0;
            command.swing = s.phase == Phase::rally && t % 41 == 0;
            const auto previous = s;
            assert(engine::tick(s, c, command, events));
            if (previous.phase != s.phase || s.tick % 79 == 0) {
                engine::Checkpoint checkpoint;
                checkpoint.clock.tick = s.tick;
                checkpoint.previous = previous;
                checkpoint.current = s;
                checkpoint.components = c;
                assert(restored.restore(checkpoint));
                ++restores;
            }
            ++ticks;
            ++sincePoint;
            assert(s.tick == t + 1 && engine::valid(s));
            const auto& score = c.rules.score();
            assert(s.score[0] == int(score.points.a) && s.score[1] == int(score.points.b));
            assert(s.games[0] == int(score.games.a) && s.games[1] == int(score.games.b));
            assert(s.server == int(score.server));
            if (s.phase == Phase::rally) {
                const auto& player = s.players[s.server];
                const auto p = player.paddle, r = player.position;
                maxReach = std::max(maxReach, std::hypot(p.x-r.x, p.z-r.z));
            }
            minHeight = std::min(minHeight, s.ball.position.y);
            for (int i = 0; i < events.count; ++i) {
                const auto& event = events.items[i];
                if (event.kind == Kind::point || event.kind == Kind::let) {
                    assert(sincePoint != 0);
                    sincePoint = 0;
                    if (event.kind == Kind::point) ++points;
                }
                if (event.kind == Kind::game) ++wins;
            }
        }
        assert(wins >= 3 && wins <= 5);
        games += wins;
        const auto terminal = s;
        for (int i = 0; i < Hz; ++i) {
            assert(engine::tick(s, c, {1,1,0,0,1,1,true,true}, events));
            assert(!events.count && s.phase == Phase::match);
            assert(s.players[0].position.x == terminal.players[0].position.x);
        }
    }
    assert(maxReach < 1.15 && minHeight >= .02);
    assert(restores > points);
    std::printf("series: %u phase boundary and periodic restores passed\n", restores);
    std::printf("series: 16 matches, %u games, %u points, %u ticks, max horizontal reach %.3f m, "
                "minimum height %.4f m\n", games, points, ticks, maxReach, minHeight);
#else
    std::puts("series: requires all native gameplay adapters");
#endif
}
