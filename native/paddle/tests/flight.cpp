#include "paddle/paddle.hpp"
#include "centre.hpp"
#include <algorithm>
#include <cmath>
#include <cstdio>

int main() {
    using namespace tt;
    const PlayerState still;
    int errors = 0;
    double worstTime = 0, worstSpeed = 0;
    for (int i=1; i<=512; ++i) {
        const double t = Dt*i/512;
        const double v = -12.0-i/40.0;
        const double a = 75.0, j = -1000.0;
        const auto position = [=](double u) { return v*u+a*u*u/2+j*u*u*u/6; };
        const auto velocity = [=](double u) { return v+a*u+j*u*u/2; };
        BallState start{{0,0,.026-position(t)},{0,0,v},{0,0,500}};
        BallState end{{0,0,start.position.z+position(Dt)},{0,0,velocity(Dt)},{0,0,499}};
        const auto c = paddle::sweepFlight(start,end,still,still);
        if (!c.hit || std::abs(c.outgoing.spin.z-(500-t/Dt))>1e-6) ++errors;
        worstTime = std::max(worstTime,std::abs(c.time-t));
        const double expected = centre::rebound(-velocity(t));
        worstSpeed = std::max(worstSpeed,std::abs(c.outgoing.velocity.z-expected));
    }
    // Both endpoints are clear, but the parabola dips into the face.
    BallState a{{0,0,.0261},{0,0,-.2}}, b{a.position,{0,0,.2}};
    if (!paddle::sweepFlight(a,b,still,still).hit) ++errors;
    // A tangent-line extrapolation would report a false contact.
    a.position.z = b.position.z = .0263;
    if (paddle::sweepFlight(a,b,still,still).hit) ++errors;
    std::printf("curved flight: %d errors, max time %.3g s, max speed %.3g m/s\n",
                errors,worstTime,worstSpeed);
    return errors || worstTime>2e-10 || worstSpeed>1e-7;
}
