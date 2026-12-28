// Compile with the integrated engine, ball, paddle and AI source files.
#include "engine/replay.hpp"
#include "match/review.hpp"
#include <cstdio>
#include <cstdlib>

using namespace tt;
#define REQUIRE(x) do { if (!(x)) { \
    std::fprintf(stderr, "seed %u tick %u failed at line %d: %s\n", \
                 seed, state.tick, __LINE__, #x); std::abort(); } } while (0)

int main() {
    unsigned anchors = 0;
    unsigned lastHits = 0, highlights = 0, overBudget = 0;
    unsigned overlap = 0, retainedCalls = 0, evictions = 0;
    unsigned complete = 0, clipped = 0, expired = 0, points = 0;
    for (unsigned seed = 0; seed < 16; ++seed) {
        Snapshot state{};
        engine::Components components;
        engine::initialize(state, components, seed);
        engine::Replay<> history;
        history.reset(state, components);
        match::RecentRallies<3> recent;
        match::RecentRallies<1> newest;
        while (state.phase != Phase::match && state.tick < 120000) {
            InputCommand input{};
            input.serve = state.phase == Phase::ready && state.server == 0;
            input.power = 0.55;
            input.swing = (state.tick + 1) % 43 == 0;
            Events events{};
            REQUIRE(engine::tick(state, components, input, events));
            REQUIRE(history.record(input, state, components));
            const auto& rally = components.rules.lastRally();
            if (rally.end != state.tick) continue;
            REQUIRE(recent.record(rally) && newest.record(rally));
            if (const auto* previous = recent.at(1)) {
                const auto single = newest.select(0, history.oldest(), state.tick, 720);
                REQUIRE(single && !single->contains(previous->end));
                ++evictions;
            }
            if (rally.call != match::Call::Point) continue;
            ++points;
            if (const auto* previous = recent.at(1)) {
                const auto bare = match::clip(rally, history.oldest(), state.tick, 720);
                const auto cut = recent.select(0, history.oldest(), state.tick, 720);
                REQUIRE(bare && cut && cut->contains(rally.end));
                overlap += bare->contains(previous->end);
                retainedCalls += cut->contains(previous->end);
            }
            for (std::size_t age = 0; age < recent.size(); ++age) {
                const auto& recorded = *recent.at(age);
                if (recorded.call != match::Call::Point) continue;
                Snapshot frame{};
                Events calls{};
                auto readDecision = [&](unsigned tick, Snapshot& decision, Events& events) {
                    return history.read(tick, 1, decision, events);
                };
                const auto segment = recent.selectVerified(age, history.oldest(), state.tick, readDecision);
                REQUIRE(bool(segment) == bool(recent.select(age, history.oldest(), state.tick)));
                if (!segment) {
                    REQUIRE(!history.read(recorded.end, 1, frame, calls));
                    ++expired;
                    continue;
                }
                const auto cut = match::finishClip(recorded, *segment, 2 * Hz);
                REQUIRE(cut && cut->last - cut->first < 2 * Hz);
                REQUIRE(cut->contains(recorded.end));
                REQUIRE(history.read(cut->first, 1, frame, calls));
                if (const auto marker = match::focus(recorded, *cut)) {
                    REQUIRE(history.read(marker->tick, 1, frame, calls));
                    REQUIRE(match::rallyFrameMatches(recorded, frame, calls));
                    bool found = false;
                    for (int i = 0; i < calls.count; ++i)
                        found |= calls.items[i].kind == marker->kind;
                    REQUIRE(found);
                    ++anchors;
#ifdef TT_MATCH_EXPORT_CUTS
                    std::printf("cut %.12f %.12f %.12f\n", cut->first * Dt,
                                marker->tick * Dt, cut->last * Dt);
#endif
                }
                ++highlights;
                overBudget += segment->last - segment->first >= 2 * Hz;
                lastHits += cut->contains(recorded.lastStrike);
                const bool hasStart = history.read(recorded.begin, 1, frame, calls);
                REQUIRE(hasStart != segment->missingStart);
                REQUIRE(history.read(segment->first, 1, frame, calls));
                REQUIRE(history.read(segment->decision, 1, frame, calls));
                unsigned awards = 0;
                for (int i = 0; i < calls.count; ++i) {
                    if (calls.items[i].kind != Kind::point) continue;
                    REQUIRE(calls.items[i].side == int(recorded.winner));
                    ++awards;
                }
                REQUIRE(awards == 1);
                if (hasStart) ++complete;
                else ++clipped;
            }
        }
        REQUIRE(state.phase == Phase::match);
    }
    std::printf("%u verified camera anchors\n", anchors);
    std::printf("%u highlights, %u initially over two seconds, %u include last hit\n",
                highlights, overBudget, lastHits);
    std::printf("prior awards within pre-roll: %u before, %u after\n", overlap, retainedCalls);
    if (retainedCalls) return 1;
    std::printf("evictions: %u\n", evictions);
    std::printf("%u points, %u complete, %u partial, %u expired\n",
                points, complete, clipped, expired);
}
