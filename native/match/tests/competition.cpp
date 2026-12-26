#include "match/report.hpp"
// Requires the engine, ball, paddle and opponent departments. Validate the
// complete public score stream without assuming who wins a particular point.
#include "engine/engine.hpp"
#include "match/match.hpp"
#include <cstdio>
#include <cstdlib>

using namespace tt;
#define REQUIRE(x) do { if (!(x)) { \
    std::fprintf(stderr, "seed %u tick %u failed at line %d: %s\n", \
                 seed, state.tick, __LINE__, #x); std::abort(); } } while (0)

int main() {
    for (unsigned seed = 0; seed < 4; ++seed) {
        Snapshot state{};
        engine::Components components;
        engine::initialize(state, components, seed);
        match::Report<> report(components.rules);
        int games[2]{}, points[2]{};
        unsigned rallies = 0;
        bool between = false;
        while (state.tick < 300000 && state.phase != Phase::match) {
            InputCommand command{};
            command.serve = state.phase == Phase::ready && state.server == 0;
            command.power = 0.55;
            Events events{};
            REQUIRE(engine::tick(state, components, command, events));
            if (components.rules.lastRally().end == state.tick)
                REQUIRE(report.record(components.rules));
            REQUIRE(!report.record(components.rules));
            if (between && state.phase == Phase::ready) {
                points[0] = points[1] = 0;
                between = false;
            }
            for (int i = 0; i < events.count; ++i) {
                const auto& e = events.items[i];
                if (e.kind == Kind::point) {
                    ++points[e.side];
                    ++rallies;
                }
                if (e.kind == Kind::game) {
                    REQUIRE(points[e.side] >= 11 && points[e.side] - points[1-e.side] >= 2);
                    ++games[e.side];
                    const auto* line = report.game(games[0] + games[1]);
                    REQUIRE(line && line->points.a == unsigned(points[0]) &&
                            line->points.b == unsigned(points[1]));
                    between = true;
                }
                if (e.kind == Kind::match) REQUIRE(games[e.side] == 3);
            }
            for (int side : {0, 1}) {
                REQUIRE(state.games[side] == games[side]);
                REQUIRE(state.score[side] == points[side]);
            }
            if (state.phase == Phase::ready) {
                const int count = points[0] + points[1];
                const int serviceChanges = count < 20 ? count / 2 : count;
                REQUIRE(state.server == int((seed + games[0] + games[1] + serviceChanges) % 2));
            }
        }
        REQUIRE(state.phase == Phase::match && (games[0] == 3 || games[1] == 3));
        REQUIRE(report.totals().points.total() == rallies);
        REQUIRE(report.winner() == (games[0] == 3 ? match::Player::A : match::Player::B));
        std::printf("seed=%u ticks=%u points=%u games=%d-%d\n",
                    seed, state.tick, rallies, games[0], games[1]);
    }
}
