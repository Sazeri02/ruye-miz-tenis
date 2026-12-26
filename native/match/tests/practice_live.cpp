// Replay physical contacts from a complete live competition through two
// service drill sessions. Leave the authoritative live match untouched.
#include "engine/engine.hpp"
#include "match/practice.hpp"
#include "match/studio.hpp"
#include <cstdio>
#include <cstdlib>

using namespace tt::match;
#define REQUIRE(x) do { if (!(x)) { \
    std::fprintf(stderr, "seed %u tick %u failed at line %d: %s\n", \
                 seed, state.tick, __LINE__, #x); std::abort(); } } while (0)

struct Drill {
    Match rules;
    PracticeLog log;
    explicit Drill(Player p) : rules({1, p, Player::A, Mode::ServePractice}), log(rules) {}
};

int main() {
    constexpr Target goal{{0, 850}, 350};
    Tick serves = 0, graded = 0, locked = 0, hits = 0;
    for (unsigned seed = 0; seed < 4; ++seed) {
        tt::Snapshot state{};
        tt::engine::Components components;
        tt::engine::initialize(state, components, seed);
        Drill drills[]{Drill(Player::A), Drill(Player::B)};
        Drill* active = nullptr;
        while (state.phase != tt::Phase::match && state.tick < 120000) {
            tt::InputCommand input{};
            input.serve = state.phase == tt::Phase::ready && state.server == 0;
            input.power = .55;
            tt::Events physical{};
            REQUIRE(tt::engine::tick(state, components, input, physical));
            for (int i = 0; i < physical.count; ++i) {
                const auto& e = physical.items[i];
                auto snapshot = state;
                if (e.kind == tt::Kind::serve) {
                    REQUIRE(!active && e.side >= 0 && e.side <= 1);
                    active = &drills[e.side];
                    REQUIRE(active->log.arm(active->rules, goal));
                    ++serves;
                }
                if (!active || e.kind > tt::Kind::serve) continue;
                const auto& live = components.rules;
                const auto& attempt = live.live() ? live.currentRally() : live.lastRally();
                tt::Events batch{};
                batch.items[batch.count++] = e;
                auto decision = consumeContacts(active->rules, snapshot, batch, &attempt.strokeToss);
                REQUIRE(decision.ok());
                if (e.kind == tt::Kind::paddle) {
                    REQUIRE(!active->log.arm(active->rules, {{0, 0}, 2000}));
                    REQUIRE(active->log.target()->radiusMm == goal.radiusMm);
                    ++locked;
                }
                if (!decision.last.rallyEnded()) continue;
                auto grade = active->log.record(active->rules.lastRally());
                REQUIRE(grade && grade->outcome != Outcome::Unmeasured);
                REQUIRE(!active->log.record(active->rules.lastRally()));
                if (grade->measured()) {
                    REQUIRE(e.kind == tt::Kind::table);
                    ++graded;
                }
                active = nullptr;
            }
        }
        REQUIRE(!active && state.phase == tt::Phase::match);
        for (const auto& d : drills) {
            REQUIRE(d.rules.score().points.total() == 0);
            hits += d.log.totals().onTarget;
        }
    }
    std::printf("%llu serves, %llu locked, %llu measured, %llu on target\n",
        static_cast<unsigned long long>(serves), static_cast<unsigned long long>(locked),
        static_cast<unsigned long long>(graded), static_cast<unsigned long long>(hits));
    return !serves || !graded || !locked;
}
