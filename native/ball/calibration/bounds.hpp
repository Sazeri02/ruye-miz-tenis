#pragma once

#include "ball/solver.hpp"

namespace tt::ball::calibration {

// Independent inequalities, no time-stepping or force evaluation. Applicable
// to an uninterrupted flight from a packet to z=0 above the playing surface.
// A passing height does not exclude hitting the rounded cord on approach.
struct PlaneBounds {
    bool bounded{};
    double earliest{}, latest{}, low{}, high{};
    double maxAbsX{};
};

// Integral of the damped response to unit acceleration. Evaluate the
// near-vacuum limit separately to avoid cancellation in t - (1-e^-at)/a.
inline double response(double a, double t) {
    const double x = a*t;
    if (x<1e-4) return t*t*(.5-x/6+x*x/24-x*x*x/120);
    return (x+std::expm1(-x))/(a*a);
}

inline PlaneBounds planeBounds(const State& b, const Air& air={}) {
    const double distance = std::abs(b.position.z);
    const double forward = std::abs(b.velocity.z);
    if (!detail::valid(b) || !(b.position.z*b.velocity.z<0) ||
        !(b.position.y>=tableY && air.density>=0 && air.drag>=0 &&
          air.spinDecay>=0 && air.maxLift>=0 && air.liftSlope>=0)) return {};

    // Drag dissipates energy and lift does no work. As long as the
    // centre stays above the table this bounds speed for the entire arc.
    const double v = std::sqrt(dot(b.velocity,b.velocity)+2*gravity*(b.position.y-tableY));
    const double k = .5*air.density*area/mass;
    const double a = k*air.drag*v;
    const double lift = k*v*std::min(air.maxLift*v,air.liftSlope*radius*norm(b.spin));
    // Forward acceleration >= -a*forwardSpeed - lift while moving
    // towards the net. Require the comparison solution to stay positive.
    double lo = 0, hi = 2*distance/forward;
    const auto travel = [&](double t) {
        return forward*t-(a*forward+lift)*response(a,t);
    };
    if (!(forward-(a*forward+lift)*(hi-a*response(a,hi))>0 &&
          travel(hi)>=distance)) return {};
    for (int i=0; i<40; ++i) {
        const double mid = (lo+hi)*.5;
        if (travel(mid)<distance) lo = mid;
        else hi = mid;
    }
    // Forward acceleration cannot exceed the lift bound. Use the
    // tighter of that comparison and the energy-based crossing time.
    const double early = std::max(distance/v,
        2*distance/(forward+std::sqrt(forward*forward+2*lift*distance)));
    const double late = hi;
    // Subtract the launch chord y0 + slope * forwardDistance. The
    // residual starts at rest and sees the same scalar drag rate.
    const double slope = b.velocity.y/forward;
    const double chord = b.position.y+slope*distance;
    const double m = lift*std::hypot(1.,slope);
    const double low = chord-(gravity+m)*late*late/2;
    const double high = chord+(m-gravity)*(m>=gravity ? late*late/2 : response(a,early));
    if (!(std::isfinite(low) && std::isfinite(high) && low<=high+1e-10)) return {};
    // Absolute lateral speed can grow only through lift. A caller
    // comparing with the net must also exclude around-the-post paths.
    const double width = std::abs(b.position.x)+std::abs(b.velocity.x)*late+lift*late*late/2;
    return {true,early-1e-10,late+1e-10,low-1e-9,high+1e-9,width+1e-9};
}

} // namespace tt::ball::calibration
