#pragma once

#include "pass.hpp"
#include "timing.hpp"

namespace tt::ball::calibration {

// A prescribed outbound velocity and spin replace the unknown paddle
// impulse. Only the first contact position is independently specified.
struct Stroke {
    Vector velocity;
    Vector spin;
    double receiverZ;
};

template<std::size_t N>
struct Series {
    std::array<Pass,N> legs{};
    std::size_t completed{};
    Alignment alignment{};
};

template<std::size_t N>
Series<N> simulate(Vector start, const std::array<Stroke,N>& strokes,
                   const std::array<Window,N+1>& windows, unsigned ticksPerLeg,
                   const Model& model = {}) {
    Series<N> result;
    std::array<double,N> durations{};
    for (std::size_t i=0; i<N; ++i) {
        const auto& stroke = strokes[i];
        const State launch{start,stroke.velocity,stroke.spin};
        auto& leg = result.legs[i];
        leg = track(launch,stroke.receiverZ,ticksPerLeg,model);
        if (leg.end!=End::crossing) return result;
        durations[i] = leg.seconds;
        start = leg.receiver.position;
        ++result.completed;
    }
    result.alignment = align(windows,durations);
    return result;
}

} // namespace tt::ball::calibration
