#pragma once
#include "ball/solver.hpp"

namespace tt::ball {

// Append to the engine's event stream. Returns false if the tick could not
// complete or the event buffer was full. Does not advance clocks or scores.
bool step(BallState& ball, std::uint32_t tick, Events& events, double dt = Dt);
inline bool step(Snapshot& snapshot, Events& events) {
    return step(snapshot.ball, snapshot.tick, events);
}

} // namespace tt::ball
