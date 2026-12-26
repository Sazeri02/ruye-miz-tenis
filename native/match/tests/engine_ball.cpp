// Optional cross-department fixture. Build once engine and ball are available.
#include "ball/ball.hpp"
#include "engine/engine.hpp"
#include "match/studio.hpp"
#include <cstdio>

namespace {
bool contact(tt::Snapshot& state, const tt::InputCommand&, tt::Events& events) noexcept {
    if (state.tick == 1) {
        events.items[events.count++] = {1, tt::Kind::serve, state.server, state.ball.position, 0};
        return true;
    }
    if (state.tick == 2) {
        // The input fixture supplies the pre-measured toss facts at impact.
        state.ball.velocity = {0, -2.0, state.server ? 6.5 : -6.5};
        events.items[events.count++] = {2, tt::Kind::paddle, state.server, state.ball.position, 6.8};
    }
    if (!tt::ball::step(state, events)) return false;
    if (state.ball.position.y <= 0.02) {
        if (events.count >= 16) return false;
        events.items[events.count++] = {state.tick, tt::Kind::floor, 0, state.ball.position, 0};
    }
    return true;
}
}

int main() {
    using namespace tt::match;
    for (unsigned seed : {0u, 1u}) {
        tt::Snapshot state{};
        tt::engine::reset(state, seed);
        const auto server = static_cast<Player>(state.server);
        Match rules({3, server, Player::A, Mode::Singles, seed});
        constexpr Toss toss{180, true, true, true, true, true, true, true, true};
        unsigned bounces = 0;
        do {
            auto next = state;
            tt::Events events{};
            if (!tt::engine::advance_tick(next, {}, events, {nullptr, nullptr, contact, nullptr}))
                return 1;
            const auto result = consumeContacts(rules, next, events, &toss);
            if (!result.ok()) return 2;
            state = next;
            for (int i = 0; i < events.count; ++i) {
                const auto& e = events.items[i];
                if (e.kind == tt::Kind::table) ++bounces;
                std::printf("seed=%u tick=%u kind=%d side=%d z=%.5f\n",
                            seed, e.tick, int(e.kind), e.side, e.position.z);
            }
        } while (state.tick < 480 && rules.live());
        if (rules.live() || bounces < 2 || state.score[seed] != 1 ||
            rules.lastRally().reason != Reason::NoReturn) return 3;
    }
}
