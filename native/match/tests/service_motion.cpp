// Controlled input sweep. One server, nine motion directions, seven
// pre-serve durations and 54 aim/power/spin combinations. Extreme positions
// are deliberate. The fixture checks adjudication, not a target hit rate.
#include "engine/engine.hpp"
#include "match/review.hpp"
#include <cstdio>
#include <cstdlib>

using namespace tt;
#define CHECK(condition) do { if (!(condition)) { \
    std::fprintf(stderr, "probe %u, line %d: %s\n", probes, __LINE__, #condition); \
    std::abort(); } } while (0)

int main() {
    unsigned probes = 0, playable = 0, neutral = 0, missed = 0;
    unsigned first = 0, second = 0, lets = 0, nets = 0;
    for (int z : {-1, 0, 1}) for (int x : {-1, 0, 1}) {
        for (int duration : {1, 24, 60, 96, 144, 192, 240}) {
            Snapshot launch{};
            engine::Components base;
            engine::initialize(launch, base, 0);
            for (int i = 0; i < duration; ++i) {
                InputCommand step{};
                step.moveX = x;
                step.moveZ = z;
                Events batch{};
                CHECK(engine::tick(launch, base, step, batch));
                CHECK(!batch.count && launch.phase == Phase::ready);
            }
            for (int dx : {-1, 0, 1}) for (int dz : {-1, 0, 1}) {
                for (int power : {0, 1}) for (int spin : {-1, 0, 1}) {
                    ++probes;
                    auto state = launch;
                    auto world = base;
                    unsigned contacts = 0;
                    bool decided = false;
                    for (int tick = 0; tick < 4*Hz; ++tick) {
                        InputCommand input{};
                        input.serve = tick == 0;
                        input.aimX = dx;
                        input.aimZ = dz;
                        input.power = power;
                        input.spin = spin;
                        Events batch{};
                        CHECK(engine::tick(state, world, input, batch));
                        if (!tick) CHECK(world.rules.phase() == match::Phase::Tossing);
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
                    CHECK(decided);
                }
            }
        }
    }
    CHECK(probes == 3402 && neutral == 378);
    CHECK(playable + missed + first + second + lets == probes);
    std::printf("probes=%u playable=%u neutral=%u no_strike=%u own_miss=%u receiver_miss=%u "
                "lets=%u faults_touching_net=%u\n",
                probes, playable, neutral, missed, first, second, lets, nets);
}
