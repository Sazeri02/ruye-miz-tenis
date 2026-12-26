// A mirrored service placement sweep through the real paddle, ball and match
// adapters. The service observations are supplied as a legal measured toss.
#include "ball/ball.hpp"
#include "match/practice.hpp"
#include "match/studio.hpp"
#include "paddle/paddle.hpp"
#include <cstdio>
#include <cmath>

using namespace tt::match;

int main() {
    const Target target{{0, 714}, 125};
    constexpr Toss legal{180, true, true, true, true, true, true, true, true};
    unsigned inside[2]{}, outside[2]{};
    for (int side = 0; side < 2; ++side) {
        const auto server = static_cast<Player>(side);
        const int sign = side ? -1 : 1;
        Match rules({1, server, Player::A, Mode::ServePractice});
        PracticeLog log(rules);
        tt::Snapshot state{};
        for (int lane = -5; lane <= 5; ++lane) {
            for (int power = 0; power <= 10; ++power) {
                if (!log.arm(rules, target)) return 12;
                state.ball = {{sign * lane * .043, .95, sign * 1.52}, {0, -3.5, 0}, {}};
                tt::PlayerState grip{};
                grip.paddle = state.ball.position;
                grip.paddle.z = sign * 1.55;
                if (!side) grip.rotation = {0, 1, 0, 0};
                auto through = grip;
                through.paddle.z -= sign * (3.5 + power * .05) * tt::Dt;
                const auto contact = tt::paddle::sweep(state.ball, grip, through);
                if (!contact.hit) return 1;
                ++state.tick;
                tt::Events events{};
                events.items[events.count++] = {state.tick, tt::Kind::serve, side, state.ball.position, 2};
                events.items[events.count++] = tt::paddle::apply(state.ball, contact, side, state.tick);
                if (!consumeContacts(rules, state, events, &legal).ok()) return 2;
                tt::Vec3 actual{};
                for (int i = 0; i < 240 && rules.live(); ++i) {
                    if (i) ++state.tick;
                    events = tt::Events{};
                    if (!tt::ball::step(state.ball, state.tick, events,
                                       i ? tt::Dt : tt::Dt - contact.time)) return 3;
                    for (int j = 0; j < events.count; ++j) {
                        const auto& hit = events.items[j];
                        if (hit.kind == tt::Kind::table && sign * hit.position.z < 0)
                            actual = hit.position;
                    }
                    if (!consumeContacts(rules, state, events).ok()) return 4;
                }
                if (rules.live() || state.score[0] || state.score[1]) return 5;
                const auto accepted = log.record(rules.lastRally());
                if (!accepted || log.record(rules.lastRally())) return 10;
                const auto result = *accepted;
                if (!result.measured() || result.trainee != server) return 6;
                const auto dx = actual.x * sign * 1000;
                const auto dz = -actual.z * sign * 1000 - target.centre.depthMm;
                if (std::abs(result.lateralMm - dx) > .500001 ||
                    std::abs(result.depthMm - dz) > .500001) return 7;
                const auto distance = std::hypot(dx, dz);
                const bool hit = result.outcome == Outcome::OnTarget;
                if (std::abs(distance - target.radiusMm) > .71 && hit != (distance <= target.radiusMm))
                    return 8;
                if (hit) ++inside[side];
                else ++outside[side];
            }
        }
        const auto& totals = log.totals();
        if (totals.measured() != 121 || totals.attempts() != 121 ||
            totals.onTarget != inside[side] || totals.offTarget != outside[side] ||
            totals.lateralSumMm != 0) return 11;
        std::printf("server %d: %u on target, %u outside\n", side, inside[side], outside[side]);
    }
    return !inside[0] || !outside[0] || inside[0] != inside[1] || outside[0] != outside[1];
}
