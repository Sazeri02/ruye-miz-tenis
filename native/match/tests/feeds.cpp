#include "ball/ball.hpp"
#include "match/studio.hpp"
#include <cstdio>
#include <cmath>
#include <algorithm>
#include <initializer_list>
#include "match/review.hpp"

using namespace tt::match;

int main() {
    double maxError = 0;
    unsigned failed = 0, invalidWins = 0, received = 0;
    for (auto feeder : {Player::A, Player::B}) {
        const int sign = feeder == Player::A ? 1 : -1;
        for (int i = -3; i <= 3; ++i) {
            for (int j = 0; j < 10; ++j) {
                for (int k = -2; k <= 2; ++k) {
                    Match rules({1, feeder, Player::A, Mode::RallyPractice});
                    tt::Snapshot state{};
                    state.ball = {{0, 1.15, sign * 1.53}, {k * 1.5, i * .55, -sign * (4.5 + .5*j)}, {}};
                    if (!rules.apply({0, Action::Feed, feeder}).accepted()) return 1;
                    bool good = false;
                    tt::Vec3 landing{};
                    for (int step = 0; step < 480 && rules.live(); ++step) {
                        tt::Events events{};
                        ++state.tick;
                        if (!tt::ball::step(state, events)) return 2;
                        if (state.ball.position.y <= .02 && events.count < 16)
                            events.items[events.count++] = {state.tick, tt::Kind::floor, 0,
                                                           state.ball.position, 1};
                        for (int e = 0; e < events.count; ++e) {
                            const auto& touch = events.items[e];
                            if (touch.kind != tt::Kind::table) continue;
                            if (!good && touch.position.y > .76 && sign * touch.position.z < 0) {
                                good = true;
                                landing = touch.position;
                            }
                            break;
                        }
                        if (!consumeContacts(rules, state, events).ok()) return 3;
                    }
                    if (rules.live() || state.score[0] || state.score[1]) return 4;
                    const auto& rally = rules.lastRally();
                    if (!completed(rally) || rally.mode != Mode::RallyPractice) return 7;
                    if (good) {
                        if (rally.winner != feeder || rally.reason != Reason::NoReturn) return 5;
                        if (!rally.openingPlacement || rally.firstReturnPlacement) return 9;
                        const auto contact = *rally.openingPlacement;
                        const auto dx = contact.rightMm - std::clamp(sign * landing.x, -.7625, .7625) * 1000;
                        const auto dz = contact.depthMm - std::min(std::abs(landing.z), 1.37) * 1000;
                        maxError = std::max({maxError, std::abs(dx), std::abs(dz)});
                        ++received;
                    } else {
                        if (rally.call != Call::RetryFeed || rally.reason != Reason::BadFeed ||
                            rally.winner != Player::None) return 8;
                        ++failed;
                        invalidWins += rally.winner == other(feeder);
                    }
                }
            }
        }
    }
    std::printf("%u valid feeds, %u missed feeds, %u invalid trainee wins\n",
                received, failed, invalidWins);
    std::printf("max placement error %.5f mm per axis\n", maxError);
    return maxError > 0.500001 || invalidWins || !failed || !received ? 6 : 0;
}
