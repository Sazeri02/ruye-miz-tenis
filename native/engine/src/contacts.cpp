#include "engine/engine.hpp"

#ifdef TT_ENGINE_BALL
#include "ball/ball.hpp"
#endif
#ifdef TT_ENGINE_PADDLE
#include "paddle/paddle.hpp"
#include "paddle/support.hpp"
#include <algorithm>
#include <iterator>
#endif

namespace tt::engine {

// Select the first impact, delegate its response, then re-sweep the residual
// time from that new state. No department receives the same elapsed time twice.
// Work on the world's private candidate so an exhausted solver can abort it.
bool contacts([[maybe_unused]] const Snapshot& start, [[maybe_unused]] Snapshot& end,
              [[maybe_unused]] Events& events,
              [[maybe_unused]] PaddleApproach* approach) noexcept {
#ifdef TT_ENGINE_PADDLE
    const auto capacity = static_cast<int>(std::size(events.items));
    if (events.count < 0 || events.count > capacity) return false;
    paddle::Support support, held;
    // Retain the last compressed contact through a surface reaction.
    // Release it on any genuine gap or change of actor.
    bool compressed = false;
    // The event packet is a presentation boundary. A blade can
    // squeeze a ball against the same surface many times in one
    // tick. Keep the first three complete alternating pairs, then
    // report any change of actor, side or surface immediately.
    const int initial = events.count;
    auto repeatPair = [&](const StudioEvent& next) {
        const auto same = [](const StudioEvent& a, const StudioEvent& b) {
            return a.kind == b.kind && a.side == b.side;
        };
        const int n = events.count;
        if (n-initial < 6 || next.kind == Kind::paddle) return false;
        const auto* p = events.items+n-6;
        return p[5].kind == Kind::paddle && same(next,p[0]) &&
               same(p[0],p[2]) && same(p[2],p[4]) &&
               same(p[1],p[3]) && same(p[3],p[5]);
    };
    double elapsed = 0;
    for (int pass = 0; pass < 96 && elapsed < Dt; ++pass) {
        const double remaining = Dt - elapsed;
        const auto from = interpolate(start, end, elapsed / Dt);
        auto probe = end.ball;
        const auto surfaces = ball::advance(probe, {}, remaining);
        // The paddle solver needs a continuous segment. Never fit a
        // curve through a table or net discontinuity. A prior surface
        // still takes precedence and invalidates both paddle predictions.
        const auto freeEnd = surfaces.count ? ball::flight(end.ball, remaining) : probe;
        paddle::Contact earliest{};
        int actor = 0;
        for (int side = 0; side < 2; ++side) {
            auto hit = paddle::sweepFlight(end.ball, freeEnd, from.players[side],
                                           end.players[side], remaining);
            if (!hit.hit || support.sustained(side,hit)) continue;
            if (compressed && hit.time == 0 && held.sustained(side,hit)) continue;
            if ((!earliest.hit || hit.time < earliest.time)) {
                earliest = hit;
                actor = side;
            }
        }

        // An initial miss does not rule out a blade on the rebound.
        // Reuse the complete probe for the ordinary free-flight case.
        if (!earliest.hit && !surfaces.count) {
            if (surfaces.exhausted) return false;
            end.ball = probe;
            return true;
        }
        if (surfaces.count && (!earliest.hit || surfaces.contacts[0].seconds <= earliest.time)) {
            // Let the ball adapter publish just this prefix, allowing
            // a nanosecond for the surface root's time tolerance.
            const double prefix = std::min(remaining, surfaces.contacts[0].seconds + 1e-9);
            Events segment{};
            if (!ball::step(end.ball, end.tick, segment, prefix)) return false;
            for (int i=0; i<segment.count; ++i) {
                // Once the same squeeze has been recorded, remove
                // the repeated surface / blade pair as a unit.
                if (repeatPair(segment.items[i])) events.count -= 2;
                if (events.count == capacity) return false;
                events.items[events.count++] = segment.items[i];
            }
            if (segment.count && segment.count <= static_cast<int>(surfaces.count)) {
                const auto& last = surfaces.contacts[segment.count-1];
                support.observe(last.centre, last.normal);
            }
            elapsed += prefix;
            continue;
        }
        if (earliest.time < 0 || earliest.time > remaining) return false;
        const auto sameBlade = [&](int slot) {
            const auto& e = events.items[slot];
            return e.kind == Kind::paddle && e.side == actor;
        };
        if (events.count-initial >= 3 && sameBlade(events.count-3) &&
            sameBlade(events.count-2) && sameBlade(events.count-1)) --events.count;
        if (events.count == capacity) return false;
        // Start from the most recent response, even if several impacts
        // share this tick. Only the selected blade needs an umpire sample.
        if (approach)
            approach->velocity[events.count] = ball::flight(end.ball, earliest.time).velocity;
        events.items[events.count++] = paddle::apply(end.ball, earliest, actor, end.tick);
        compressed = support.settle(actor, earliest, end.ball);
        if (compressed) held = support;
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
