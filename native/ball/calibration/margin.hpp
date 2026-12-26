#pragma once

#include "ball/solver.hpp"

namespace tt::ball::calibration {

// An infinite-width net gives a conservative clearance for over-net
// returns only. Compute the shortest distance from a chord to its top
// or mesh. The three minima can occur at different times.
inline double chordClearance(Vector a, Vector b) {
    const auto delta = b-a;
    auto gap = [&](double u) {
        const auto p = a+delta*std::clamp(u,0.,1.);
        return std::hypot(p.z,std::max(0.,p.y-netY));
    };
    double result = std::min(gap(0),gap(1));
    const double d2 = delta.y*delta.y+delta.z*delta.z;
    if (d2>0) result = std::min(result,gap(-((a.y-netY)*delta.y+a.z*delta.z)/d2));
    if (delta.z) result = std::min(result,gap(-a.z/delta.z));
    if (delta.y) result = std::min(result,gap((netY-a.y)/delta.y));
    return result-radius;
}

struct Landing {
    bool target{};
    double netGap{}, edgeGap{}, descent{}, seconds{};
};

// Start at physical impact, preserving the remaining fraction of that
// game tick. Follow the same event ordering as a normal advance.
inline Landing margin(State b, double remaining, const Model& m={}) {
    if (!(remaining>=0 && remaining<=fixedStep) || !detail::valid(b) ||
        b.position.y<tableY || b.position.z*b.velocity.z>=0) return {};
    const double initialZ = b.position.z;
    const double v2 = dot(b.velocity,b.velocity)+2*gravity*(b.position.y-tableY);
    const auto& air = m.air;
    const double a = gravity+.5*air.density*area/mass*v2*(air.drag+air.maxLift);
    double closest = std::numeric_limits<double>::infinity(), time = 0;
    for (int i=0; i<=2*Hz; ++i) {
        const auto start = b.position;
        const auto step = advance(b,m,!i && remaining ? remaining : fixedStep);
        if (step.exhausted || !detail::valid(b)) return {};
        const auto& c = step.contacts[0];
        const auto end = step.count ? c.centre : b.position;
        const double dt = step.count ? c.seconds : (!i && remaining ? remaining : fixedStep);
        // A curve bounded in acceleration differs from its chord by at
        // most a dt²/8. Distance to the net is 1-Lipschitz.
        const double error = a*dt*dt/8+1e-9;
        if (std::min(start.y,end.y)<tableY+error) return {};
        closest = std::min(closest,chordClearance(start,end)-error);
        time += dt;
        if (!step.count) continue;
        if (c.kind!=Impact::Table || initialZ*end.z>=0) return {};
        const auto edge = std::min(halfWidth-std::abs(end.x),halfLength-std::abs(end.z));
        return {true,closest,edge,-c.incoming.y,time};
    }
    return {};
}
} // namespace tt::ball::calibration
