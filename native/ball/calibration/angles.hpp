#pragma once

#include "ball/calibration/bounds.hpp"
#include "ball/trajectory.hpp"

namespace tt::ball::calibration {

// Offline intervention on one packet, not an inverse paddle command.
// Hold the speed, spin vector, lateral velocity and contact point fixed.
inline State elevated(State b, int quarterDegrees) {
    const double radians = quarterDegrees*(3.141592653589793/720);
    const double speed = std::hypot(b.velocity.y,b.velocity.z);
    b.velocity.y = speed*std::sin(radians);
    b.velocity.z = std::copysign(speed*std::cos(radians),b.velocity.z);
    return b;
}

struct Grid {
    int first = -1;
    int last = -1;
    int count{};
    int runs{};

    void record(int q) {
        if (!count) first = q;
        if (!count || last+1!=q) ++runs;
        last = q;
        ++count;
    }
};

// Deliberate perturbations. These are not statistical confidence limits.
inline std::array<Model,5> variations() {
    std::array<Model,5> models{};
    int i = 1;
    for (double drag : {.44,.50}) for (double slope : {.50,.70}) {
        models[i].air.drag = drag;
        models[i].air.liftSlope = slope;
        ++i;
    }
    return models;
}

struct Search {
    Grid nominal{}, common{};
    bool valid{};
};

inline Search search(const State& b, const std::array<Model,5>& models=variations()) {
    if (!detail::valid(b) || b.position.z*b.velocity.z>=0 || b.position.y<tableY)
        return {};
    Search result{};
    for (int q=0; q<=180; ++q) {
        const State shot = elevated(b,q);
        for (unsigned i=0; i<models.size(); ++i) {
            const auto r = predictFirst(shot,2*Hz,models[i]);
            if (r.outcome==Outcome::failure) return {};
            // Admit only a first contact with the opposite table.
            // A net touch is excluded even if followed by a legal landing.
            if (r.outcome!=Outcome::contact || r.first.kind!=Impact::Table ||
                r.first.centre.z*b.position.z>=0) break;
            if (!i) result.nominal.record(q);
            if (i+1==models.size()) result.common.record(q);
        }
    }
    result.valid = true;
    return result;
}

} // namespace tt::ball::calibration
