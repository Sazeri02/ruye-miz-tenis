#pragma once
#include "contracts/studio.hpp"

namespace tt::paddle {

// Provisional gameplay profiles. Grip is the fraction of slip removed when
// Coulomb friction permits. These are tunable inputs, not measurements.
struct Rubber {
    double restitution, friction, grip;
    // Fraction [0,1] of the tangential compression impulse returned by
    // elastic rubber. Full grip with zero return sticks at separation.
    double tangentialReturn{};
    // Optional compression speed (m/s) at which normal rebound energy
    // halves. Zero leaves the normal coefficient constant.
    double lossSpeed{};
    // Positive onset (m/s) uses only compression above this closing speed
    // for additional losses and elastic shear. Zero preserves the fixed
    // tangential return and applies lossSpeed to the whole approach.
    double compressionOnset{};
};
inline constexpr Rubber inverted{0.81, 1.15, 1.0};
inline constexpr Rubber matchInverted{
    inverted.restitution, inverted.friction, inverted.grip, 0.12, 40., 4.
};
inline constexpr Rubber shortPips{0.84, 0.66, 0.78};
inline constexpr Rubber antiSpin{0.68, 0.18, 0.38};

struct Equipment {
    double halfWidth = 0.075, halfHeight = 0.079, halfDepth = 0.006;
    Rubber front = matchInverted, back = matchInverted, rim{0.53,0.30,0.60};
    // Positive mass (kg) allows recoil of a uniform elliptic cylinder.
    // Zero prescribes a motion unaffected by the contact impulse.
    double effectiveMass{};
    // Shaft follows the head along local -Y and shares the rim response.
    // Its mass is not included in the optional head inertia.
    bool includeHandle = true;
};

enum class Surface { Front, Back, Edge, Handle };
struct Contact {
    bool hit{};
    double time{}; // seconds from beginning of interval
    Surface surface{};
    Vec3 point{}, normal{}, surfaceVelocity{};
    Vec3 impulse{}; // N s applied to ball
    BallState outgoing{}; // at contact, before integrating the rest of the tick
    double faceWeight{}; // 0 for pure rim, 1 for pure rubber
    Vec3 deltaVelocity{}, deltaOmega{}; // optional blade recoil in world space
    double normalImpulse{}; // compressive part of the reaction, N s
    bool frictionLimited{}; // Coulomb cap prevented the requested transfer
    // Distance the overlap recovery displaced the centre along the blade
    // normal. A simultaneous support may oppose that motion.
    double separation{};
};

// First closing contact. Ball center travels at constant velocity; paddle
// follows the shortest rotation arc with a linearly interpolated center.
// Compare with other collision times before applying the response.
// Non-finite inputs or degenerate poses yield a miss.
Contact sweep(const BallState& ball, const PlayerState& from, const PlayerState& to,
              double seconds = Dt, const Equipment& equipment = {});

// As sweep, but interpolate the unobstructed incoming trajectory with a
// cubic Hermite segment and linearly interpolated spin. Supply the state
// from the flight integrator BEFORE any table/net responses.
Contact sweepFlight(const BallState& start, const BallState& freeEnd,
                    const PlayerState& from, const PlayerState& to,
                    double seconds = Dt, const Equipment& equipment = {});

// Call exactly once if this is the selected event. Does not advance flight.
StudioEvent apply(BallState& ball, const Contact& hit, int side, std::uint32_t tick);

} // namespace tt::paddle
