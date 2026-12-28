#pragma once
#include "paddle/paddle.hpp"
#include <algorithm>
#include <cmath>

// Independent scalar checks for centred match shots. Work with speeds
// in the face frame, before converting the result to impulses or spin.
namespace centre {
inline double rebound(double closing) {
    constexpr auto rubber = tt::paddle::matchInverted;
    const double extra = std::max(0.,closing-rubber.compressionOnset);
    return closing*rubber.restitution*rubber.lossSpeed/std::hypot(rubber.lossSpeed,extra);
}

inline double gain(double closing, double slip) {
    constexpr auto rubber = tt::paddle::matchInverted;
    // A shell stops 2.5 m/s of slip per 1 m/s tangential velocity change.
    const double capacity = 2.5*rubber.friction*closing;
    if (closing<=rubber.compressionOnset || std::abs(slip)>=capacity) return rubber.grip;
    const double available = (capacity-std::abs(slip))/capacity;
    return rubber.grip*(1+rubber.tangentialReturn*available*(1-rubber.compressionOnset/closing));
}
} // namespace centre
