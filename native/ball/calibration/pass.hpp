#pragma once

#include "ball/trajectory.hpp"

namespace tt::ball::calibration {

// Offline comparison of a simulated return with an assumed receiver depth.
// No paddle is modelled here. A crossing is not evidence of a successful hit.
enum class End { crossing, missed, net, floor, expired, invalid };

struct Pass {
    End end = End::invalid;
    double seconds{};
    State receiver{};
    Contact bounce{};
};

// Consider clean single-bounce returns only, travelling toward the other end.
// Off-table target planes avoid ambiguous ordering with rim contacts.
inline Pass track(State b, double targetZ, unsigned ticks, const Model& model = {}) {
    if (!detail::valid(b) || !std::isfinite(targetZ) ||
        std::abs(targetZ)<=halfLength+radius || b.position.z*targetZ>=0) return {};
    const double direction = targetZ>0 ? 1 : -1;
    bool bounced = false;
    Contact bounce{};
    for (unsigned tick=0; tick<ticks; ++tick) {
        const State start = b;
        const auto events = advance(b,model);
        if (events.exhausted || !detail::valid(b)) return {};
        for (unsigned i=0; i<events.count; ++i) {
            const auto& hit = events.contacts[i];
            if (hit.kind!=Impact::Table) return {End::net};
            if (bounced || hit.centre.z*direction<=0) return {End::missed};
            bounced = true;
            bounce = hit;
            bounce.seconds += tick*fixedStep;
        }
        if (b.position.z*direction >= std::abs(targetZ)) {
            if (!bounced) return {End::missed};
            double lo = 0, hi = fixedStep;
            for (int i=0; i<32; ++i) {
                const double middle = (lo+hi)/2;
                Trajectory cursor(start,1,model);
                State at{};
                if (!cursor.sample(middle,at)) return {};
                if (direction*(at.position.z-targetZ)<0) lo = middle;
                else hi = middle;
            }
            Trajectory cursor(start,1,model);
            if (!cursor.sample(hi,b)) return {};
            if (b.position.y <= radius) return {End::floor};
            return {End::crossing,tick*fixedStep+hi,b,bounce};
        }
        if (b.position.y <= radius) return {End::floor};
    }
    return {End::expired};
}
} // namespace tt::ball::calibration
