// Game-entry probe. Even seeds start with player A serving. Release the
// serve once, then leave the server idle to isolate the first return.
// Success rates are measurements, never expected outcomes for the AI.
#include "engine/engine.hpp"
#include "match/report.hpp"
#include <cstdio>
#include <cstdlib>

using namespace tt;
using match::Opening;
#define CHECK(condition) do { if (!(condition)) { \
    std::fprintf(stderr, "seed %u line %d: %s\n", seed, __LINE__, #condition); \
    std::abort(); } } while (0)

struct Bucket {
    unsigned wins{}, faults{}, unreturned{}, failed{}, landed{}, other{};
    unsigned net{}, ownCourt{}, away{};
    void add(const match::Replay& r) {
        wins += r.winner == match::Player::A;
        switch (match::opening(r)) {
        case Opening::ServiceFault: ++faults; break;
        case Opening::Unreturned: ++unreturned; break;
        case Opening::Returned: ++landed; break;
        case Opening::Failed:
            ++failed;
            if (r.lastNet && *r.lastNet >= *r.lastStrike) ++net;
            else if (r.lastBounce && *r.lastBounce >= *r.lastStrike) ++ownCourt;
            else ++away;
            break;
        case Opening::Other: ++other; break;
        }
    }
    void print(const char* name) const {
        std::printf("%s wins=%u faults=%u unreturned=%u failed=%u landed=%u other=%u "
                    "failed_with_net=%u own_half=%u away=%u\n",
                    name, wins, faults, unreturned, failed, landed, other, net, ownCourt, away);
    }
};

match::Replay play(unsigned seed, InputCommand serve) {
    Snapshot state{};
    engine::Components world;
    engine::initialize(state, world, seed);
    match::Report<> report(world.rules);
    CHECK(state.phase == Phase::ready && state.server == 0);
    for (int t = 1; t <= 8 * Hz; ++t) {
        Events events{};
        CHECK(engine::tick(state, world, t == 1 ? serve : InputCommand{}, events));
        CHECK(state.tick == static_cast<unsigned>(t));
        if (world.rules.live()) continue;
        CHECK(report.record(world.rules));
        const auto& r = world.rules.lastRally();
        const auto& stats = report.totals();
        CHECK(r.begin == 1 && r.end == state.tick);
        CHECK(stats.points.a == unsigned(state.score[0]) && stats.points.b == unsigned(state.score[1]));
        if (r.call == match::Call::Point && r.receiverBounce) {
            CHECK(r.serverBounce && r.serviceStrike);
            CHECK(*r.serviceStrike < *r.serverBounce && *r.serverBounce < *r.receiverBounce);
            CHECK(!stats.serviceFaults.total());
            if (r.reason == match::Reason::BadReturn && r.strokes == 2) {
                CHECK(r.winner == match::Player::A && !r.returns && stats.failedReturns.b == 1);
                CHECK(r.lastStrike && *r.lastStrike > *r.receiverBounce);
            }
            if (r.returns) CHECK(stats.returned.b == 1);
        }
        return r;
    }
    CHECK(false);
    std::abort();
}

int main() {
    Bucket total, shortTap, neutralTap;
    for (int z : {1, 0, -1}) for (int spin : {-1, 0, 1})
    for (int x : {-1, 0, 1}) for (int hold : {0, 1}) {
        // Defaults in controls/input.ts and commands.ts, press duration 0 or 360 ms.
        InputCommand cmd{};
        cmd.serve = true;
        cmd.aimZ = .88 * z;
        cmd.aimX = .88 * x;
        cmd.spin = spin;
        const double trim = -cmd.aimZ * .25, base = hold ? 1 : .28;
        cmd.power = .76 * (base + trim * (trim > 0 ? 1-base : base));
        Bucket row;
        for (unsigned seed = 0; seed < 64; seed += 2) {
            const auto r = play(seed, cmd);
            row.add(r);
            total.add(r);
            if (!hold && z == 1) shortTap.add(r);
            if (!hold && !z && !x && !spin) neutralTap.add(r);
        }
        std::printf("aim=%d,%d spin=%d hold=%d ", x, z, spin, hold);
        row.print("row");
    }
    shortTap.print("short_tap");
    neutralTap.print("neutral_centre_tap");
    total.print("all");
}
