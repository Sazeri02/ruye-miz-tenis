#include "engine/replay.hpp"

#ifdef __EMSCRIPTEN__
#include <array>
#include <emscripten/emscripten.h>

// A separate borrowed packet with the public studio v1 layout. The JS
// caller supplies no memory addresses. Live packets remain untouched.
// Invalid, expired or future samples return null. Copy before the next seek.
extern "C" EMSCRIPTEN_KEEPALIVE const double* tt_engine_replay(double tick, double alpha) {
    using namespace tt;
    if (!(tick >= 0 && tick <= UINT32_MAX) || tick != static_cast<std::uint32_t>(tick))
        return nullptr;
    Snapshot s{};
    Events events{};
    if (!engine::review(static_cast<std::uint32_t>(tick), alpha, s, events)) return nullptr;
    static std::array<double, 39 + 7 * 16> packet;
    static_assert(std::size(events.items) == 16);
    auto p = packet.begin();
    auto vec = [&](Vec3 v) {
        *p++ = v.x;
        *p++ = v.y;
        *p++ = v.z;
    };
    *p++ = 1;
    *p++ = Hz;
    *p++ = s.tick;
    *p++ = static_cast<int>(s.phase);
    *p++ = s.server;
    for (int score : s.score) *p++ = score;
    for (int games : s.games) *p++ = games;
    vec(s.ball.position);
    vec(s.ball.velocity);
    vec(s.ball.spin);
    for (const auto& player : s.players) {
        vec(player.position);
        vec(player.paddle);
        const auto q = player.rotation;
        vec({q.x, q.y, q.z});
        *p++ = q.w;
    }
    *p++ = events.count;
    for (int i = 0; i < events.count; ++i) {
        const auto& event = events.items[i];
        *p++ = event.tick;
        *p++ = static_cast<int>(event.kind);
        *p++ = event.side;
        vec(event.position);
        *p++ = event.speed;
    }
    return packet.data();
}
#endif
