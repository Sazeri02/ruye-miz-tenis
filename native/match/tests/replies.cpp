// Follow both the receive and the server's reply to an actual award.
// Sample the neutral trigger used by the engine rally test, then vary
// command timing. A contact alone does not imply a correct return.
#include "engine/engine.hpp"
#include "match/review.hpp"
#include <algorithm>
#include <cstdio>
#include <cstdlib>

using namespace tt;
#define REQUIRE(x) do { if (!(x)) { \
    std::fprintf(stderr, "seed %u swing %u tick %u failed line %d: %s\n", \
                 seed, swing, state.tick, __LINE__, #x); std::abort(); } } while (0)

struct Results {
    unsigned landedReceive{}, raw{}, struck{}, landed{}, missed{}, calls{};
    unsigned first = UINT32_MAX, last = 0;
};

void play(unsigned seed, unsigned swing, Results& row) {
    Snapshot state{};
    engine::Components world;
    engine::initialize(state, world, seed);
    REQUIRE(state.server == 0);
    bool touched = false;
    for (unsigned tick = 1; tick <= 8 * Hz; ++tick) {
        InputCommand command{};
        command.serve = tick == 1;
        command.power = .55;
        command.swing = tick == swing;
        Events events{};
        REQUIRE(engine::tick(state, world, command, events));
        REQUIRE(state.tick == tick);
        for (int i = 0; i < events.count; ++i) {
            const auto& e = events.items[i];
            if (e.kind == Kind::paddle && e.side == 0 && tick >= swing) touched = true;
        }
        const auto& r = world.rules.lastRally();
        if (r.end != state.tick) continue;
        REQUIRE(match::rulingMatches(r, state, events));
        ++row.calls;
        if (r.call == match::Call::Point) {
            row.raw += touched;
            row.struck += r.strokes >= 3;
            row.landed += r.returns >= 2;
            if (r.firstReturnBounce) {
                const auto bounce = static_cast<unsigned>(*r.firstReturnBounce);
                ++row.landedReceive;
                row.first = std::min(row.first, bounce);
                row.last = std::max(row.last, bounce);
            }
            if (r.returns == 1 && r.reason == match::Reason::NoReturn) {
                REQUIRE(r.winner == match::Player::B && r.strokes == 2);
                ++row.missed;
            }
        }
        return;
    }
    REQUIRE(false);
}

int main() {
    for (unsigned swing : {395, 370, 380, 390, 400, 410, 420, 430, 440, 450}) {
        Results row;
        for (unsigned seed = 0; seed < 128; seed += 2) play(seed, swing, row);
        std::printf("command=%u calls=%u received=%u touches=%u approved=%u landed=%u "
                    "misses=%u bounce=%u..%u\n", swing, row.calls, row.landedReceive, row.raw,
                    row.struck, row.landed, row.missed, row.landedReceive ? row.first : 0, row.last);
    }
}
