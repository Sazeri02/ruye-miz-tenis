#pragma once

#include "contracts/studio.hpp"
#include <cmath>

namespace tt::ball {

// Right-handed world, Y up, X across, Z along the table. SI throughout.
using Vector = tt::Vec3;
using State = tt::BallState;

constexpr Vector operator+(Vector a, Vector b) { return {a.x+b.x, a.y+b.y, a.z+b.z}; }
constexpr Vector operator-(Vector a, Vector b) { return {a.x-b.x, a.y-b.y, a.z-b.z}; }
constexpr Vector operator*(Vector a, double k) { return {a.x*k, a.y*k, a.z*k}; }

constexpr double dot(Vector a, Vector b) { return a.x*b.x + a.y*b.y + a.z*b.z; }
constexpr Vector cross(Vector a, Vector b) {
    return {a.y*b.z-a.z*b.y, a.z*b.x-a.x*b.z, a.x*b.y-a.y*b.x};
}
inline double norm(Vector a) { return std::sqrt(dot(a,a)); }

inline constexpr double radius = 0.020;
inline constexpr double mass = 0.0027;
inline constexpr double area = 3.14159265358979323846 * radius * radius;
inline constexpr double gravity = 9.80665;

struct Air {
    double density = 1.204;
    double drag = 0.47; // upper bound, including the fast-flight correction
    double liftSlope = 0.60;
    double maxLift = 0.40;
    double spinDecay = 0.082; // provisional exponential rate in 1/s
};

namespace detail {
inline double smoothRamp(double x, double lo, double hi) {
    if (x<=lo) return 0;
    if (x>=hi) return 1;
    const double t = (x-lo)/(hi-lo);
    return t*t*(3-2*t);
}

struct AirScale {
    double drag = 1;
    double lift = 1;
};

// Fit to Sakai et al. (2016), J2340102, Tables 1–2. All transitions
// between the measured conditions are provisional. See 02-ball-physics.md.
inline AirScale flightScale(double speed, Vector spinCrossVelocity) {
    constexpr double viscosity = 1.5e-5; // assumed kinematic viscosity, m²/s
    const double reynolds = speed*(2*radius/viscosity);
    if (reynolds<=30000) return {}; // includes rest, no division by zero

    const double spinRatio = radius*norm(spinCrossVelocity)/(speed*speed);
    const double weight = smoothRamp(reynolds,30000,40000);
    const double lowSpin = 1-smoothRamp(spinRatio,0,.3);
    const double highSpin = smoothRamp(spinRatio,.5,1);

    double dragLoss = weight*(lowSpin+highSpin)*.05;
    double lift = 1-weight*highSpin*.03;

    // Drag and lift minima occur at different spin ratios. Move both
    // towards lower ratios as speed rises, holding the last profile above
    // Re 90000. Do not infer lift reversal from a near-zero measurement.
    constexpr double onset = .36, dragRecovery = .94;
    if (reynolds>40000 && spinRatio>onset && spinRatio<dragRecovery) {
        const double crisis = smoothRamp(reynolds,40000,90000);
        const double shift = .20*(1-crisis);
        const auto dip = [&](double peak, double end) {
            const double centre = peak+shift;
            return spinRatio<centre ? smoothRamp(spinRatio,onset+shift,centre)
                                    : 1-smoothRamp(spinRatio,centre,end);
        };
        dragLoss += crisis*dip(.58,dragRecovery)*.21;
        lift *= 1-crisis*dip(.49,.85);
    }
    // Scaling preserves custom air settings and the solver's upper bounds.
    return {1-dragLoss/Air{}.drag,lift};
}
} // namespace detail

inline Vector acceleration(Vector v, Vector w, const Air& air) {
    const double speed = norm(v);
    const double k = 0.5 * air.density * area / mass;
    const Vector lift = cross(w, v);
    // S = R |w x v| / |v|^2. Saturate CL smoothly as S increases.
    // Use transverse spin only, avoiding a singular unit vector at zero speed.
    const double limit = air.maxLift * dot(v,v);
    const double slope = air.liftSlope * radius;
    const double denominator = std::sqrt(limit*limit + slope*slope*dot(lift,lift));
    const double gain = denominator > 0 ? slope * limit / denominator : 0;
    const auto scale = detail::flightScale(speed,lift);
    return Vector{0,-gravity,0} +
           (lift * (gain*scale.lift) - v * (air.drag*scale.drag*speed)) * k;
}

// Classical RK4. The position and velocity use the same acceleration stages.
// Decay of spin is exact within free flight, reset by contact impulses.
inline State flight(State b, double dt, const Air& air = {}) {
    const auto v1 = b.velocity;
    const double half = dt * 0.5;
    const double decay = std::exp(-air.spinDecay * half);
    const auto wm = b.spin * decay;
    const auto we = wm * decay;
    const auto a1 = acceleration(v1, b.spin, air);
    const auto v2 = v1 + a1*half;
    const auto a2 = acceleration(v2, wm, air);
    const auto v3 = v1 + a2*half;
    const auto a3 = acceleration(v3, wm, air);
    const auto v4 = v1 + a3*dt;
    const auto a4 = acceleration(v4, we, air);
    return {b.position + (v1 + (v2+v3)*2 + v4)*(dt/6),
            v1 + (a1 + (a2+a3)*2 + a4)*(dt/6), we};
}

} // namespace tt::ball
