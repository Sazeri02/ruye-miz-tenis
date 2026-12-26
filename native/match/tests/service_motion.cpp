// Controlled input sweep. One server, nine motion directions, seven
// pre-serve durations and 54 aim/power/spin combinations. Extreme positions
// are deliberate. The fixture checks adjudication, not a target hit rate.
#include "engine/replay.hpp"
#include "match/service_review.hpp"
#include "match/review.hpp"
#include <cstdio>
#include <cstdlib>

using namespace tt;
#define CHECK(condition) do { if (!(condition)) { \
    std::fprintf(stderr, "probe %u, line %d: %s\n", probes, __LINE__, #condition); \
    std::abort(); } } while (0)

int main() {
    static engine::Replay<> prefix, history;
    unsigned restored = 0, tossReviews = 0, delayed = 0, longestSetup = 0;
    unsigned probes = 0, playable = 0, neutral = 0, missed = 0;
    unsigned first = 0, second = 0, lets = 0, nets = 0;
    for (int z : {-1, 0, 1}) for (int x : {-1, 0, 1}) {
        for (int duration : {1, 24, 60, 96, 144, 192, 240}) {
            Snapshot launch{};
            engine::Components base;
            engine::initialize(launch, base, 0);
            prefix.reset(launch, base);
            for (int i = 0; i < duration; ++i) {
                InputCommand step{};
                step.moveX = x;
                step.moveZ = z;
                Events batch{};
                CHECK(engine::tick(launch, base, step, batch));
                CHECK(prefix.record(step, launch, base));
                CHECK(!batch.count && launch.phase == Phase::ready);
            }
            for (int dx : {-1, 0, 1}) for (int dz : {-1, 0, 1}) {
                for (int power : {0, 1}) for (int spin : {-1, 0, 1}) {
                    ++probes;
                    history = prefix;
                    auto state = launch;
                    auto world = base;
                    unsigned contacts = 0;
                    bool decided = false, released = false;
                    for (int tick = 0; tick < 4*Hz; ++tick) {
                        InputCommand input{};
                        input.serve = tick == 0;
                        input.aimX = dx;
                        input.aimZ = dz;
                        input.power = power;
                        input.spin = spin;
                        Events batch{};
                        CHECK(engine::tick(state, world, input, batch));
                        CHECK(history.record(input, state, world));
                        // A one-tick request may first plant the server's
                        // feet. This interval must not consume a point.
                        if (state.phase == Phase::ready) {
                            CHECK(!released && !batch.count && !world.rules.live());
                            CHECK(!state.score[0] && !state.score[1] && state.server == 0);
                            continue;
                        }
                        if (!released) {
                            CHECK(world.rules.phase() == match::Phase::Tossing);
                            CHECK(batch.count == 1 && batch.items[0].kind == Kind::serve);
                            CHECK(batch.items[0].side == 0 && batch.items[0].tick == state.tick);
                            CHECK(world.rules.currentRally().begin == state.tick);
                            released = true;
                            delayed += tick > 0;
                            if (unsigned(tick) > longestSetup) longestSetup = tick;
                        }
                        for (int i = 0; i < batch.count; ++i) {
                            const auto& e = batch.items[i];
                            contacts += e.kind == Kind::paddle && e.side == 0;
                        }
                        if (world.rules.phase() == match::Phase::Playable) {
                            const auto& r = world.rules.currentRally();
                            CHECK(contacts && r.serverBounce && r.receiverBounce);
                            CHECK(!r.nets && !state.score[0] && !state.score[1]);
                            CHECK(match::reviewToss(r.strokeToss).primary == match::Reason::None);
                            ++playable;
                            neutral += !x && !z;
                        } else if (!world.rules.live()) {
                            const auto& r = world.rules.lastRally();
                            CHECK(match::rulingMatches(r, state, batch));
                            auto read = [&](unsigned t, Snapshot& snap, Events& events) {
                                return history.read(t, 1, snap, events);
                            };
                            Snapshot frame{};
                            Events replay{};
                            CHECK(read(state.tick, frame, replay));
                            CHECK(match::rulingMatches(r, frame, replay));
                            CHECK(read(launch.tick, frame, replay));
                            CHECK(frame.phase == Phase::ready && replay.count == 0);
                            CHECK(frame.players[0].position.x == launch.players[0].position.x);
                            CHECK(frame.players[0].position.z == launch.players[0].position.z);
                            ++restored;
                            const auto evidence = match::serviceEvidence(r, history.oldest(),
                                state.tick, match::View::FollowA, read);
                            CHECK(bool(evidence) == bool(r.serviceStrike));
                            if (evidence) {
                                CHECK(evidence->sampledRiseMm >= 160 && evidence->lastIncomingY < 0);
                                ++tossReviews;
                            }
                            if (r.call == match::Call::Let) {
                                CHECK(r.nets && !state.score[0] && !state.score[1]);
                                ++lets;
                            } else {
                                CHECK(r.call == match::Call::Point && r.winner == match::Player::B);
                                CHECK(state.score[0] == 0 && state.score[1] == 1);
                                if (r.reason == match::Reason::MissedToss) {
                                    CHECK(!contacts && !r.serviceStrike);
                                    ++missed;
                                } else {
                                    CHECK(r.reason == match::Reason::BadServe && contacts);
                                    CHECK(r.serviceStrike && !r.receiverBounce);
                                    CHECK(match::reviewToss(r.strokeToss).primary == match::Reason::None);
                                    if (r.serverBounce) ++second;
                                    else ++first;
                                    nets += r.nets != 0;
                                }
                            }
                        } else continue;
                        decided = true;
                        break;
                    }
                    CHECK(released && decided);
                }
            }
        }
    }
    std::printf("delayed=%u max_setup_ticks=%u\n", delayed, longestSetup);
    CHECK(restored == probes - playable && tossReviews == first + second + lets);
    std::printf("replayed_decisions=%u replayed_strikes=%u\n", restored, tossReviews);
    CHECK(probes == 3402 && neutral == 378);
    CHECK(playable + missed + first + second + lets == probes);
    std::printf("probes=%u playable=%u neutral=%u no_strike=%u own_miss=%u receiver_miss=%u "
                "lets=%u faults_touching_net=%u\n",
                probes, playable, neutral, missed, first, second, lets, nets);
}
