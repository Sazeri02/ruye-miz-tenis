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
    double drag = 0.47;
    double liftSlope = 0.60;
    double maxLift = 0.40;
    double spinDecay = 0.082;
};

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
    return Vector{0,-gravity,0} + (lift * gain - v * (air.drag * speed)) * k;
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
