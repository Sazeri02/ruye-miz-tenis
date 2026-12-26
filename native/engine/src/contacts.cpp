#include "engine/engine.hpp"

#ifdef TT_ENGINE_BALL
#include "ball/ball.hpp"
#endif
#ifdef TT_ENGINE_PADDLE
#include "paddle/paddle.hpp"
#include <algorithm>
#include <iterator>
#endif

namespace tt::engine {

// Select the first impact, delegate its response, then re-sweep the residual
// time from that new state. No department receives the same elapsed time twice.
// Work on the world's private candidate so an exhausted solver can abort it.
bool contacts([[maybe_unused]] const Snapshot& start, [[maybe_unused]] Snapshot& end,
              [[maybe_unused]] Events& events) noexcept {
#ifdef TT_ENGINE_PADDLE
    double elapsed = 0;
    for (int pass = 0; pass < 16 && elapsed < Dt; ++pass) {
        const double remaining = Dt - elapsed;
        const auto from = interpolate(start, end, elapsed / Dt);
        paddle::Contact earliest{};
        int actor = 0;
        for (int side = 0; side < 2; ++side) {
            auto hit = paddle::sweep(end.ball, from.players[side], end.players[side], remaining);
            if (hit.hit && (!earliest.hit || hit.time < earliest.time)) {
                earliest = hit;
                actor = side;
            }
        }
        if (!earliest.hit) return ball::step(end.ball, end.tick, events, remaining);

        // A table or net response invalidates a linear paddle prediction.
        // Probe on a copy, then use the ball adapter to publish only that
        // prefix. Include a nanosecond for the surface root's time tolerance.
        auto probe = end.ball;
        auto surfaces = ball::advance(probe, {}, remaining);
        if (surfaces.count && surfaces.contacts[0].seconds <= earliest.time) {
            const double prefix = std::min(remaining, surfaces.contacts[0].seconds + 1e-9);
            if (!ball::step(end.ball, end.tick, events, prefix)) return false;
            elapsed += prefix;
            continue;
        }
        if (earliest.time < 0 || earliest.time > remaining || events.count < 0 ||
            events.count >= static_cast<int>(std::size(events.items))) return false;
        events.items[events.count++] = paddle::apply(end.ball, earliest, actor, end.tick);
        elapsed += earliest.time;
    }
    return elapsed >= Dt;
#elif defined(TT_ENGINE_BALL)
    return ball::step(end, events);
#else
    return true;
#endif
}

} // namespace tt::engine
