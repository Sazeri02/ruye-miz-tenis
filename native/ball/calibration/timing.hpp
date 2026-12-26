#pragma once

#include <algorithm>
#include <array>
#include <cmath>
#include <cstddef>

namespace tt::ball::calibration {

struct Window {
    double earliest, latest; // inclusive times in seconds from a common epoch
};

enum class Match { invalid, incompatible, possible };
struct Alignment {
    Match result = Match::invalid;
    Window first{}; // possible absolute time of the first stroke
};

// For a known sequence of flight durations, each observation bounds the
// same unknown origin. Intersect the shifted windows, preserving dependence
// on shared strokes. No independence assumption or probabilistic weighting.
template<std::size_t N>
Alignment align(const std::array<Window,N>& strokes,
                const std::array<double,N-1>& durations) {
    static_assert(N>=2, "At least two stroke windows are required");
    auto first = strokes[0];
    double offset = 0;
    for (std::size_t i=0; i<N; ++i) {
        const auto& w = strokes[i];
        if (!std::isfinite(w.earliest) || !std::isfinite(w.latest)
            || w.earliest>w.latest) return {};
        if (i) {
            const double dt = durations[i-1];
            if (!(dt>0) || !std::isfinite(dt)) return {};
            offset += dt;
            if (!std::isfinite(offset)) return {};
        }
        first.earliest = std::max(first.earliest,w.earliest-offset);
        first.latest = std::min(first.latest,w.latest-offset);
    }
    // Roundoff at coincident endpoints is much smaller than a frame or tick.
    if (first.earliest-first.latest>1e-11) return {Match::incompatible,{}};
    first.latest = std::max(first.latest,first.earliest);
    return {Match::possible,first};
}

} // namespace tt::ball::calibration
