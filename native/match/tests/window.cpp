// Compile with the integrated engine, ball, paddle and AI source files.
#include "engine/replay.hpp"
#include "match/review.hpp"
#include <array>
#include <cstdio>
#include <cstdlib>

using namespace tt;
#define REQUIRE(x) do { if (!(x)) { \
    std::fprintf(stderr, "seed %u tick %u failed at line %d: %s\n", \
                 seed, state.tick, __LINE__, #x); std::abort(); } } while (0)

int main() {
    unsigned overlap = 0, retainedCalls = 0;
    unsigned complete = 0, clipped = 0, expired = 0, points = 0;
    for (unsigned seed = 0; seed < 16; ++seed) {
        Snapshot state{};
        engine::Components components;
        engine::initialize(state, components, seed);
        engine::Replay<> history;
        history.reset(state, components);
        std::array<match::Replay, 3> recent{};
        match::Replay previous{};
        while (state.phase != Phase::match && state.tick < 120000) {
            InputCommand input{};
            input.serve = state.phase == Phase::ready && state.server == 0;
            input.power = 0.55;
            input.swing = (state.tick + 1) % 43 == 0;
            Events events{};
            REQUIRE(engine::tick(state, components, input, events));
            REQUIRE(history.record(input, state, components));
            const auto& rally = components.rules.lastRally();
            if (rally.call != match::Call::Point || rally.end != state.tick) continue;
            if (previous.id) {
                const auto bare = match::clip(rally, history.oldest(), state.tick, 720);
                const auto cut = match::isolatedClip(rally, history.oldest(), state.tick,
                                                     720, 0, &previous, nullptr);
                REQUIRE(bare && cut && cut->contains(rally.end));
                overlap += bare->contains(previous.end);
                retainedCalls += cut->contains(previous.end);
            }
            previous = rally;
            recent[points++ % recent.size()] = rally;
            for (const auto& recorded : recent) {
                if (!recorded.id) continue;
                Snapshot frame{};
                Events calls{};
                const auto segment = match::clip(recorded, history.oldest(), state.tick);
                if (!segment) {
                    REQUIRE(!history.read(recorded.end, 1, frame, calls));
                    ++expired;
                    continue;
                }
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
    std::printf("prior awards within pre-roll: %u before, %u after\n", overlap, retainedCalls);
    if (retainedCalls) return 1;
    std::printf("%u points, %u complete, %u partial, %u expired\n",
                points, complete, clipped, expired);
}
