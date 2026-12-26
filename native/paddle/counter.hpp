#pragma once
#include "paddle/paddle.hpp"
#include "ball/solver.hpp"
#include "paddle/src/rotation_math.hpp"
#include <cmath>
#include <optional>

namespace tt::paddle {

// Horizontal travel defines the frame. Positive top produces a downward
// contribution to Magnus acceleration. All components are in rad/s.
struct SpinFrame {
    double top{}, side{}, axial{};
};

inline std::optional<SpinFrame> spinFrame(const BallState& state) {
    const auto& v = state.velocity;
    const auto& w = state.spin;
    const double speed = std::hypot(v.x,v.z);
    if (!std::isfinite(speed) || speed <= 1e-8 ||
        !std::isfinite(w.x) || !std::isfinite(w.y) || !std::isfinite(w.z))
        return std::nullopt;
    const double x = v.x/speed, z = v.z/speed;
    return SpinFrame{w.x*z-w.z*x, w.y, w.x*x+w.z*z};
}

// Advisory first-flight result. Other players and further blade contacts
// are deliberately excluded.
enum class Landing { Unknown, Net, Table, BelowTable };
struct Placement {
    Landing first{};
    Vec3 centre{};
    double seconds{}; // measured from the hit
};

inline Placement placement(const Contact& strike, const ball::Model& model = {}) {
    if (!strike.hit || !(strike.time>=0 && strike.time<=Dt)) return {};
    auto state=strike.outgoing;
    double elapsed=0;
    // Start on the same phase as the game. A full tick at contact would
    // shift every RK4 half-step in the predicted flight.
    for (int i=0;i<=2*Hz;++i) {
        const double dt=i ? Dt : Dt-strike.time;
        if (!dt) continue;
        const auto surfaces=ball::advance(state,model,dt);
        if (surfaces.exhausted) return {};
        if (surfaces.count) {
            const auto& hit=surfaces.contacts[0];
            return {hit.kind==ball::Impact::Table ? Landing::Table : Landing::Net,
                    hit.centre,elapsed+hit.seconds};
        }
        elapsed+=dt;
        if (state.position.y<ball::tableY && state.velocity.y<0)
            return {Landing::BelowTable,state.position,elapsed};
    }
    return {};
}

// Rigid rotation about a horizontal axis perpendicular to the reference
// normal. Positive radians open the chosen face. Use the SAME rotation on
// every pose in the window so there is no added wrist angular speed.
inline std::optional<Quat> elevation(Vec3 normal, double radians) {
    const double r=detail::norm2(normal.x,normal.z);
    if (!(r>1e-8 && std::isfinite(r) && std::isfinite(normal.y) &&
          std::abs(radians)<=detail::pi)) return std::nullopt;
    const auto sc=detail::sinCos(.5*radians);
    return Quat{-normal.z/r*sc.sin,0,normal.x/r*sc.sin,sc.cos};
}

inline PlayerState reorient(PlayerState pose, Quat rotation) {
    const auto a=rotation, b=pose.rotation;
    pose.rotation={
        a.w*b.x+a.x*b.w+a.y*b.z-a.z*b.y,
        a.w*b.y+a.y*b.w+a.z*b.x-a.x*b.z,
        a.w*b.z+a.z*b.w+a.x*b.y-a.y*b.x,
        a.w*b.w-a.x*b.x-a.y*b.y-a.z*b.z};
    return pose;
}

} // namespace tt::paddle
