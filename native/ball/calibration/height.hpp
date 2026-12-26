#pragma once

#include "ball/calibration/serve.hpp"
#include "ball/calibration/angles.hpp"

namespace tt::ball::calibration {

// Union of conditional height intervals for a long, uninterrupted carry.
// A timestamp is known only within +/- halfWidth of each model's crossing.
// The post-bounce state remains fixed. No camera or pose error is included.
enum class Height { unknown, low, high, ambiguous };
struct Band {
    double lower{}, upper{};
    Height label() const {
        if (lower<=tableY) return Height::unknown;
        if (upper<netY+radius) return Height::low;
        if (lower>=netY+radius) return Height::high;
        return Height::ambiguous;
    }
};

inline Band timing(const State& b, double halfWidth,
                   const std::array<Model,5>& models=variations()) {
    if (!(halfWidth>=0 && halfWidth<=2)) return {};
    Band band{};
    for (const auto& model : models) {
        const auto r = receive(b,model);
        const auto& line = r.line;
        if (r.carry!=Carry::longBall || line.seconds<halfWidth) return {};
        // The air force cannot add energy. Bound |ay| down to table
        // height, then require the entire interval to remain above it.
        const auto& air = model.air;
        const double v2 = dot(b.velocity,b.velocity)+2*gravity*(b.position.y-tableY);
        const double a = gravity+.5*air.density*area/mass*v2*(air.drag+air.maxLift);
        const double dy = halfWidth*(std::abs(line.vertical)+.5*a*halfWidth)+1e-9;
        if (!(line.height-dy>tableY)) return {};
        if (!band.lower || line.height-dy<band.lower) band.lower = line.height-dy;
        band.upper = std::max(band.upper,line.height+dy);
    }
    return band;
}

} // namespace tt::ball::calibration
