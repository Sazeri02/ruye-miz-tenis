#pragma once

#include "engine/components.hpp"

#ifdef TT_ENGINE_MATCH
namespace tt::engine {

inline bool awaiting_local_return(const Snapshot& s, const Components& c) noexcept {
    return s.phase == Phase::rally && c.rules.live() && !c.toss &&
           c.rules.nextHitter() == match::Player::A;
}

// The stored age names the pose about to run, including the final pose.
inline int recovery_ticks(const Components& c) noexcept {
    const int age = c.stroke[0].age;
    return age ? swingTicks + 1 - age : 0;
}

// Called before biomechanics and the paddle pose, on the private candidate.
inline void resolve_return_input(const Snapshot& next, Components& c) noexcept {
    auto& input = c.command[0];
    auto& pending = c.pendingReturn;
    const int remaining = recovery_ticks(c);
    if (remaining) {
        // At most one 60 Hz frame of recovery. The latest edge wins.
        if (input.swing && !input.serve && remaining <= returnBufferTicks &&
            awaiting_local_return(next, c)) {
            pending = {next.tick, input.aimX, input.aimZ, input.power, input.spin};
            input.swing = false;
        }
    } else if (pending) {
        if (!input.swing && !input.serve && awaiting_local_return(next, c) &&
            next.tick - pending->tick <= returnBufferTicks) {
            input = {input.moveX, input.moveZ, pending->aimX, pending->aimZ,
                     pending->power, pending->spin, true, false};
        }
        pending.reset();
    }
}

} // namespace tt::engine
#endif
