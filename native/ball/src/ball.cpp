#include "ball/ball.hpp"
#include <iterator>

namespace tt::ball {

bool step(BallState& ball, std::uint32_t tick, Events& events, double dt) {
    const auto result = advance(ball, {}, dt);
    for (unsigned i = 0; i < result.count; ++i) {
        if (events.count < 0 || events.count >= static_cast<int>(std::size(events.items)))
            return false;
        const auto& c = result.contacts[i];
        const bool table = c.kind == Impact::Table;
        events.items[events.count++] = {
            tick, table ? Kind::table : Kind::net, c.centre.z >= 0 ? 0 : 1,
            c.centre, norm(c.incoming)
        };
    }
    return !result.exhausted;
}

} // namespace tt::ball
