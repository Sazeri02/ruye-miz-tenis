#pragma once
#include "ball/solver.hpp"

namespace tt::ball {

// Append to the engine's event stream. Returns false if the tick could not
// complete or the event buffer was full. Failure preserves state and events.
// Does not advance clocks or scores.
bool step(BallState& ball, std::uint32_t tick, Events& events, double dt = Dt) noexcept;
inline bool step(Snapshot& snapshot, Events& events) noexcept {
    return step(snapshot.ball, snapshot.tick, events);
}

// Compatible with engine::Systems::contact for flight-only simulation.
inline bool system(Snapshot& snapshot, const InputCommand&, Events& events) noexcept {
    return snapshot.phase != Phase::rally || step(snapshot,events);
}

} // namespace tt::ball
