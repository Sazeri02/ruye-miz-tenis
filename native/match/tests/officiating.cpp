// Compile with the live engine, opponent, ball, paddle and match modules.
#include "engine/replay.hpp"
#include "match/service_review.hpp"
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstdlib>

using namespace tt;
#define REQUIRE(x) do { if (!(x)) { \
    std::fprintf(stderr, "seed %u tick %u failed at line %d: %s\n", \
                 seed, state.tick, __LINE__, #x); std::abort(); } } while (0)

int main() {
    unsigned reviews = 0, frames = 0;
    unsigned serves = 0, landings = 0, total = 0;
    int minRise = INT32_MAX, maxRise = 0;
    for (unsigned seed = 0; seed < 16; ++seed) {
        Snapshot state{};
        engine::Components world;
        engine::initialize(state, world, seed);
        engine::Replay<> history;
        history.reset(state, world);
        double release = 0, peak = 0;
        while (state.phase != Phase::match && state.tick < 300000) {
            InputCommand input{};
            input.serve = state.phase == Phase::ready && state.server == 0;
            input.swing = (state.tick + 1) % 43 == 0;
            input.power = .55;
            const auto before = state;
            Events events{};
            REQUIRE(engine::tick(state, world, input, events));
            REQUIRE(history.record(input, state, world));
            if (world.rules.phase() == match::Phase::Tossing) {
                if (world.rules.currentRally().begin == state.tick)
                    release = peak = state.ball.position.y;
                peak = std::max(peak, state.ball.position.y);
                REQUIRE(state.ball.position.y > .78);
                REQUIRE(std::abs(state.ball.position.z) > 1.39);
            }
            const auto& last = world.rules.lastRally();
            const auto& attempt = last.end == state.tick ? last : world.rules.currentRally();
            if (attempt.serviceStrike == state.tick) {
                ++serves;
                const auto facts = attempt.strokeToss;
                REQUIRE(match::reviewToss(facts).primary == match::Reason::None);
                REQUIRE(before.ball.velocity.y < 0 && facts.falling);
                REQUIRE(facts.riseMm >= 160);
                const auto sampled = int(std::floor(1000 * (peak - release)));
                REQUIRE(facts.riseMm == sampled || facts.riseMm == sampled + 1);
                minRise = std::min(minRise, facts.riseMm);
                maxRise = std::max(maxRise, facts.riseMm);
            }
            if (last.end != state.tick) continue;
            REQUIRE(match::completed(last));
            auto read = [&](match::Tick tick, Snapshot& frame, Events& events) {
                ++frames;
                return history.read(static_cast<unsigned>(tick), 1, frame, events);
            };
            if (last.begin >= history.oldest() && last.serviceStrike) {
                const auto evidence = match::serviceEvidence(last, history.oldest(), state.tick,
                                                              match::View::FollowA, read);
                REQUIRE(evidence && evidence->sampledPeak > evidence->release);
                REQUIRE(evidence->sampledPeak < evidence->contact && evidence->lastIncomingY < 0);
                REQUIRE(evidence->minEndClearanceMm > 0 && evidence->minHeightClearanceMm > 0);
                REQUIRE(std::abs(evidence->sampledRiseMm - last.strokeToss.riseMm) < 1);
                REQUIRE(evidence->ruling.primary == match::Reason::None);
                ++reviews;
            }
            landings += last.receiverBounce && last.call == match::Call::Point;
            total += last.call == match::Call::Point;
        }
        REQUIRE(state.phase == Phase::match);
    }
    std::printf("reviews=%u frames=%u\n", reviews, frames);
    std::printf("points=%u serves=%u landed=%u rise=%d..%d mm\n",
                total, serves, landings, minRise, maxRise);
}
