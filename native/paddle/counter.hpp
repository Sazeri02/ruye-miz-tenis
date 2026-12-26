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

// Offline pose study on one predicted stroke tick. A candidate must
// produce its own closing contact and a direct first table bounce. Reject
// uncertain starts, earlier surface hits and transfers to the rim or grip.
struct Counter {
    PlayerState from{}, to{};
    Contact strike{};
    Placement landing{};
    double radians{};
    double brushDelta{}; // change in vertical blade speed (m/s)
};

struct CounterGoal {
    double inset=.05; // metres inside all four half-table edges
    // Zero accepts either spin. Otherwise require at least this magnitude
    // in the requested direction (+top / -back) in rad/s.
    double signedTop{};
    // Optional symmetric perturbation in radians to test around a solution.
    double tolerance{};
};

inline std::optional<Counter> counter(const BallState& start, const PlayerState& from,
        const PlayerState& to, int actor, CounterGoal goal={}, const Equipment& gear={},
        const ball::Model& model={}) {
    const double inset=goal.inset;
    if (!std::isfinite(goal.signedTop) || !(goal.tolerance>=0 && goal.tolerance<=.24))
        return std::nullopt;
    if ((actor!=0 && actor!=1) || !(inset>=0 && inset<ball::halfLength*.5))
        return std::nullopt;
    auto end=start;
    const auto surfaces=ball::advance(end,model);
    if (surfaces.exhausted) return std::nullopt;
    if (surfaces.count) end=ball::flight(start,Dt,model.air);
    const auto valid=[&](const Contact& h) {
        return h.hit && h.time>0 && h.normalImpulse>0 && h.faceWeight>=1-1e-9 &&
               (!surfaces.count || h.time<surfaces.contacts[0].seconds);
    };
    const auto ref=sweepFlight(start,end,from,to,Dt,gear);
    if (!valid(ref)) return std::nullopt;
    const double direction=actor ? 1. : -1.;
    const auto evaluate=[&](PlayerState a, PlayerState b, double angle, double brush,
                            double margin, double requested) -> std::optional<Counter> {
        const auto h=sweepFlight(start,end,a,b,Dt,gear);
        if (!valid(h) || h.surface!=ref.surface || h.outgoing.velocity.z*direction<=0)
            return std::nullopt;
        const auto spin=spinFrame(h.outgoing);
        if (!spin || (requested>0 && spin->top<requested) ||
            (requested<0 && spin->top>requested)) return std::nullopt;
        const auto land=placement(h,model);
        const double depth=land.centre.z*direction;
        if (land.first!=Landing::Table || depth<=margin || depth>=ball::halfLength-margin ||
            std::abs(land.centre.x)>=ball::halfWidth-margin) return std::nullopt;
        return Counter{a,b,h,land,angle,brush};
    };
    const auto robust=[&](const Counter& c, double delta) {
        const auto q=elevation(c.strike.normal,delta);
        if (!q) return false;
        const auto test=evaluate(reorient(c.from,*q),reorient(c.to,*q),c.radians+delta,
                                 c.brushDelta,0,goal.signedTop);
        return test.has_value();
    };
    // First preserve the original centre trajectory. Try a faster or
    // slower brush only if the requested transfer cannot be made by pitch.
    // Anchor at the predicted contact and re-sweep both displaced endpoints.
    for (int j=0;j<=(goal.signedTop==0 ? 0 : 4);++j)
    for (int i=0;i<=24;++i) {
        const double angle=(i%2 ? 1 : -1)*((i+1)/2)*.02;
        const auto q=elevation(ref.normal,angle);
        if (!q) return std::nullopt;
        auto a=reorient(from,*q), b=reorient(to,*q);
        const double brush=(goal.signedTop<0 ? -1. : 1.)*.5*j;
        a.paddle.y-=brush*ref.time;
        b.paddle.y+=brush*(Dt-ref.time);
        const auto result=evaluate(a,b,angle,brush,inset,goal.signedTop);
        if (result && (!goal.tolerance ||
                       (robust(*result,-goal.tolerance) && robust(*result,goal.tolerance))))
            return result;
    }
    return std::nullopt;
}

} // namespace tt::paddle
