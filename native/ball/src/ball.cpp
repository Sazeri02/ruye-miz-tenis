#include "ball/ball.hpp"
#include <iterator>

namespace tt::ball {

namespace {
bool valid(const BallState& b) {
    return std::isfinite(dot(b.position,b.position))
        && std::isfinite(dot(b.velocity,b.velocity))
        && std::isfinite(dot(b.spin,b.spin));
}
}

bool step(BallState& ball, std::uint32_t tick, Events& events, double dt) noexcept {
    const int capacity = static_cast<int>(std::size(events.items));
    if (events.count < 0 || events.count > capacity || !valid(ball)) return false;
    auto candidate = ball;
    const auto result = advance(candidate, {}, dt);
    if (result.exhausted || !valid(candidate)
        || static_cast<int>(result.count) > capacity-events.count) return false;
    for (unsigned i = 0; i < result.count; ++i) {
        const auto& c = result.contacts[i];
        const bool table = c.kind == Impact::Table;
        events.items[events.count++] = {
            tick, table ? Kind::table : Kind::net, c.centre.z >= 0 ? 0 : 1,
            c.centre, norm(c.incoming)
        };
    }
    ball = candidate;
    return true;
}

} // namespace tt::ball
