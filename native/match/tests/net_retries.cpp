// Reach the net using normal game commands only. Independent of the
// controlled trajectory perturbations in the officiating stress test.
#include "engine/replay.hpp"
#include "match/umpire.hpp"
#include "match/service_review.hpp"
#include <cstdio>
#include <cstdlib>

using namespace tt;
#define CHECK(condition) do { if (!(condition)) { \
    std::fprintf(stderr, "retreat %u, line %d: %s\n", steps, __LINE__, #condition); \
    std::abort(); } } while (0)

int main() {
    static engine::Replay<> history, prefix;
    Snapshot setup{};
    engine::Components initial;
    engine::initialize(setup, initial, 0);
    prefix.reset(setup, initial);
    unsigned probes = 0, lets = 0, faults = 0, repeats = 0;
    for (unsigned steps = 1; steps <= 85; ++steps) {
        InputCommand move{};
        move.moveZ = 1;
        Events idle{};
        CHECK(engine::tick(setup, initial, move, idle) && idle.count == 0);
        CHECK(prefix.record(move, setup, initial));
        if (steps < 50) continue;
        for (int x : {-1, 0, 1}) for (int z : {0, 1})
        for (int spin : {0, 1}) for (int hold : {0, 1}) {
            ++probes;
            auto state = setup;
            auto world = initial;
            history = prefix;
            InputCommand serve{};
            serve.serve = true;
            serve.aimX = .88 * x;
            serve.aimZ = .88 * z;
            serve.spin = spin;
            const double base = hold ? 1 : .28;
            serve.power = .76 * (base - serve.aimZ * .25 * base);
            unsigned net = 0, release = 0;
            Events events{};
            for (int t = 0; t < Hz*4; ++t) {
                const auto cmd = t ? InputCommand{} : serve;
                events = {};
                CHECK(engine::tick(state, world, cmd, events));
                CHECK(history.record(cmd, state, world));
                if (state.phase == Phase::ready) {
                    CHECK(!release && !events.count && !world.rules.live());
                    CHECK(!state.score[0] && !state.score[1]);
                    continue;
                }
                for (int i = 0; i < events.count; ++i) {
                    if (events.items[i].kind == Kind::serve) {
                        CHECK(!release && events.items[i].side == 0);
                        release = state.tick;
                    }
                    if (events.items[i].kind == Kind::net) net = state.tick;
                }
                if (!world.rules.live() || world.rules.phase() == match::Phase::Playable) break;
            }
            CHECK(release);
            // Keep every launch in the trace. Automatic stance adjustments
            // can remove all net contacts for a given input calibration.
            const bool live = world.rules.live();
            const auto r = live ? world.rules.currentRally() : world.rules.lastRally();
            CHECK(r.begin == release);
            if (!r.nets) {
                if (live) CHECK(world.rules.phase() == match::Phase::Playable && r.receiverBounce);
                else CHECK(r.call == match::Call::Point && state.score[1] == 1);
                std::printf("flight %u %d %d %d %d %u 0 %u %d 0\n",
                            steps, x, z, spin, hold, release, state.tick, state.score[1]);
                continue;
            }
            CHECK(!live);
            CHECK(r.lastNet == net && r.serverBounce && r.serviceStrike);
            CHECK(match::rulingMatches(r, state, events));
            const auto cue = match::archivedCue(r);
            CHECK(cue && cue->signalServer == match::Player::None && !cue->towelBreak);
            auto read = [&](match::Tick t, Snapshot& frame, Events& batch) {
                return history.read(t, 1, frame, batch);
            };
            const auto toss = match::serviceEvidence(r, history.oldest(), state.tick,
                                                     match::View::FollowA, read);
            CHECK(toss && toss->sampledRiseMm >= 160 && toss->lastIncomingY < 0);
            Snapshot end{};
            Events replay{};
            CHECK(read(r.end, end, replay) && match::rulingMatches(r, end, replay));
            CHECK(!state.score[0] && state.server == 0);
            if (r.call == match::Call::Let) {
                CHECK(r.reason == match::Reason::NetServe && cue->raiseHand);
                CHECK(!state.score[1] && !cue->firstPoints && !cue->secondPoints);
                ++lets;
            } else {
                CHECK(r.reason == match::Reason::BadServe && !cue->raiseHand);
                CHECK(state.score[1] == 1 && cue->secondPoints == 1);
                ++faults;
            }
            const auto award = state.tick;
            while (state.phase == Phase::point && state.tick < award + Hz + 1) {
                events = {};
                CHECK(engine::tick(state, world, {}, events));
                CHECK(!events.count && state.score[1] == end.score[1] && state.server == 0);
            }
            CHECK(state.phase == Phase::ready && state.tick == award + Hz);
            InputCommand retry{};
            retry.power = .76 * .28;
            retry.serve = true;
            do {
                events = {};
                CHECK(engine::tick(state, world, retry, events));
                retry = {};
                CHECK(!events.count || world.rules.live());
            } while (state.phase == Phase::ready && state.tick < award + 4*Hz);
            CHECK(events.count == 1 && events.items[0].kind == Kind::serve && events.items[0].side == 0);
            CHECK(world.rules.currentRally().id == 2 && state.score[1] == end.score[1]);
            repeats += r.call == match::Call::Let;
            std::printf("net %u %d %d %d %d %u %u %u %d %u\n",
                        steps, x, z, spin, hold, release, net, award, end.score[1], state.tick);
        }
    }
    std::printf("probes=%u lets=%u faults=%u repeats=%u\n", probes, lets, faults, repeats);
}
