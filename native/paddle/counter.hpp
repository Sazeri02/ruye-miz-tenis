#pragma once
#include "paddle/paddle.hpp"
#include "ball/solver.hpp"
#include "paddle/src/rotation_math.hpp"
#include <array>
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

namespace detail {
inline bool usable(const PlayerState& pose) {
    const auto q=pose.rotation;
    const double length=q.x*q.x+q.y*q.y+q.z*q.z+q.w*q.w;
    return std::isfinite(length) && length>1e-20 && std::isfinite(ball::norm(pose.paddle));
}

inline bool usable(const BallState& state) {
    return std::isfinite(ball::norm(state.position)) && std::isfinite(ball::norm(state.velocity))
        && std::isfinite(ball::norm(state.spin));
}
} // namespace detail

// Advisory first-flight result. Other players and further blade contacts
// are deliberately excluded.
enum class Landing { Unknown, Net, Table, BelowTable };
struct Placement {
    Landing first{};
    Vec3 centre{};
    double seconds{}; // measured from the hit
};

inline Placement placement(const Contact& strike, const ball::Model& model = {}) {
    if (!strike.hit || !(strike.time>=0 && strike.time<=Dt) ||
        !detail::usable(strike.outgoing)) return {};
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

// Store this small, immutable adjustment at stroke commitment, if feasible.
// Sample against the ORIGINAL planned pose at each tick. The instant t=0
// begins the anticipated contact tick. No samples of the moving ball
// are needed after commitment. Apply reach and speed limits separately.
struct CounterMotion {
    Vec3 reference{};
    double radians{}, brushDelta{}, anchor{};
    int brushTicks=8;

    PlayerState sample(PlayerState base, double t) const {
        constexpr double ramp=12*Dt;
        if (!(t>-ramp && t<Dt+ramp)) return base;
        const double edge=t<0 ? -t : (t>Dt ? t-Dt : 0);
        const auto blend=[&](double duration) {
            const double u=std::max(0.,1-edge/duration);
            return u*u*(3-2*u);
        };
        const auto q=elevation(reference,radians*blend(ramp));
        if (!q) return base;
        // Delay the vertical brush until the initial reach has decelerated.
        base.paddle.y+=brushDelta*(t-anchor)*blend(brushTicks*Dt);
        return reorient(base,*q);
    }
};

// Offline pose study on one predicted stroke tick. A candidate must
// produce its own closing contact and a direct first table bounce. Reject
// uncertain starts, earlier surface hits and transfers to the rim or grip.
struct Counter {
    PlayerState from{}, to{};
    Contact strike{};
    Placement landing{};
    CounterMotion motion{};
};

struct CounterGoal {
    double inset=.05; // metres inside all four half-table edges
    // Zero accepts either spin. Otherwise require at least this magnitude
    // in the requested direction (+top / -back) in rad/s.
    double signedTop{};
    // Optional symmetric perturbation in radians to test around a solution.
    double tolerance{};
    bool screen=false; // optional approximate rejection of unpromising angles
    // Optional upper limits for the caller's available movement. Zero
    // forbids that adjustment. Larger values do not expand the search.
    double maxElevation=.24; // radians
    double maxBrush=2; // m/s
};

namespace detail {
// Optional cost reduction for stroke search only. Estimate obvious net,
// short or long misses in unobstructed flight, allowing 25 mm of slack.
// Coarse chords can discard real possibilities. Every accepted path still
// has to pass the full solver with the original time grid and contacts.
inline bool promising(BallState b, double direction, const ball::Air& air) {
    if (ball::norm(b.velocity)>20 || ball::norm(b.spin)>800) return true;
    constexpr double slack=.025;
    for (int i=0;i<40;++i) {
        const auto a=b.position;
        b=ball::flight(b,1./40,air);
        const auto p=b.position;
        if (a.z*direction<0 && p.z*direction>=0) {
            const double t=a.z/(a.z-p.z);
            const double x=a.x+t*(p.x-a.x), y=a.y+t*(p.y-a.y);
            if (std::abs(x)<ball::netX-slack && y<ball::netY+ball::radius-slack) return false;
        }
        constexpr double y=ball::tableY+ball::radius;
        if (a.y>y && p.y<=y) {
            const double t=(a.y-y)/(a.y-p.y);
            const double depth=direction*(a.z+t*(p.z-a.z));
            return depth>=-slack && depth<=ball::halfLength+slack;
        }
    }
    return true;
}
} // namespace detail

inline std::optional<Counter> counter(const BallState& start, const PlayerState& from,
        const PlayerState& to, int actor, CounterGoal goal={}, const Equipment& gear={},
        const ball::Model& model={}) {
    if (!detail::usable(start) || !detail::usable(from) || !detail::usable(to))
        return std::nullopt;
    if (!(goal.maxElevation>=0 && goal.maxBrush>=0 &&
          std::isfinite(goal.maxElevation) && std::isfinite(goal.maxBrush)))
        return std::nullopt;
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
        if (goal.screen && !detail::promising(h.outgoing,direction,model.air))
            return std::nullopt;
        const auto land=placement(h,model);
        const double depth=land.centre.z*direction;
        if (land.first!=Landing::Table || depth<=margin || depth>=ball::halfLength-margin ||
            std::abs(land.centre.x)>=ball::halfWidth-margin) return std::nullopt;
        return Counter{a,b,h,land,{ref.normal,angle,brush,ref.time}};
    };
    const auto robust=[&](const Counter& c, double delta) {
        const auto q=elevation(c.strike.normal,delta);
        if (!q) return false;
        const auto test=evaluate(reorient(c.from,*q),reorient(c.to,*q),c.motion.radians+delta,
                                 c.motion.brushDelta,0,goal.signedTop);
        return test.has_value();
    };
    // First preserve the original centre trajectory. Try a faster or
    // slower brush only if the requested transfer cannot be made by pitch.
    // Anchor at the predicted contact and re-sweep both displaced endpoints.
    for (int j=0;j<=(goal.signedTop==0 ? 0 : 4) && .5*j<=goal.maxBrush;++j)
    for (int i=0;i<=24;++i) {
        const double angle=(i%2 ? 1 : -1)*((i+1)/2)*.02;
        if (std::abs(angle)>goal.maxElevation) break;
        if (!elevation(ref.normal,angle)) return std::nullopt;
        const double brush=(goal.signedTop<0 ? -1. : 1.)*.5*j;
        const CounterMotion motion{ref.normal,angle,brush,ref.time};
        const auto a=motion.sample(from,0), b=motion.sample(to,Dt);
        const auto result=evaluate(a,b,angle,brush,inset,goal.signedTop);
        if (result && (!goal.tolerance ||
                       (robust(*result,-goal.tolerance) && robust(*result,goal.tolerance))))
            return result;
    }
    return std::nullopt;
}

namespace detail {
// A deep receiver can commit just before the ball bounces. Only cross a
// table discontinuity when the entire blade is provably out of range.
// Account for motion on both sides of that bounce without interpolating
// through the change in velocity. Reject ambiguous close volleys.
inline bool distantBounce(const BallState& start, const ball::Result& r, const PlayerState& a,
                          const PlayerState& b, const Equipment& gear) {
    using namespace tt::ball;
    if (r.count!=1 || r.contacts[0].kind!=Impact::Table) return false;
    const auto& bounce=r.contacts[0];
    const double blunt=norm2(std::max(gear.halfWidth,gear.halfHeight),gear.halfDepth);
    const double shaft=gear.includeHandle ? gear.halfHeight+.126 : 0;
    const double speed=std::max(norm(start.velocity),norm(bounce.outgoing));
    const double reach=std::max(blunt,shaft)+radius+norm(b.paddle-a.paddle);
    return norm(bounce.centre-a.paddle)>reach+(speed+gravity*Dt)*Dt+.001;
}
} // namespace detail

// Project ONE candidate swing at commitment using poses on the game grid.
// The caller owns the base path, including reach/footwork prediction.
// A missing forecast, an earlier impact, a partial ramp, or excessive
// blade speed invalidates the plan. Do not retroactively edit a live pose.
struct CounterPlan {
    int contactTick{}; // offset of the tick end from path[0]
    CounterMotion motion{};
    PlayerState sample(PlayerState base, int tick) const {
        return motion.sample(base,(double(tick)-contactTick+1)*Dt);
    }
};

template<std::size_t N>
inline std::optional<CounterPlan> planCounter(BallState state,
        const std::array<PlayerState,N>& path, int actor, CounterGoal goal,
        double maxSpeed, const Equipment& gear={}, const ball::Model& model={}) {
    static_assert(N>=26 && N<=Hz+1, "Supply the complete stroke at simulation frequency");
    if (!(maxSpeed>0 && std::isfinite(maxSpeed))) return std::nullopt;
    if (!detail::usable(state)) return std::nullopt;
    // A bad frame makes the nominal sweep look like a miss. That could
    // let a later contact through despite an unknown earlier collision.
    for (const auto& pose:path)
        if (!detail::usable(pose)) return std::nullopt;
    const auto initial=state;
    for (int i=1;i+12<int(N);++i) {
        auto end=state;
        const auto surfaces=ball::advance(end,model);
        if (surfaces.exhausted) return std::nullopt;
        if (surfaces.count) {
            if (!detail::distantBounce(state,surfaces,path[i-1],path[i],gear)) return std::nullopt;
            state=end;
            continue;
        }
        const auto hit=sweepFlight(state,end,path[i-1],path[i],Dt,gear);
        if (!hit.hit) { state=end; continue; }
        if (i<13) return std::nullopt;
        const auto trial=counter(state,path[i-1],path[i],actor,goal,gear,model);
        if (!trial) return std::nullopt;
        CounterPlan plan{i,trial->motion};
        // The approach may already be at full extension speed. Fit the
        // brush ramp into the available motion without changing the two
        // contact poses, raising the speed limit or clipping the impulse.
        const auto feasible=[&](int ticks) {
            plan.motion.brushTicks=ticks;
            auto prev=path[0].paddle;
            using namespace tt::ball;
            for (int j=1;j<=i+12;++j) {
                const auto p=plan.sample(path[j],j).paddle;
                if (!(norm(p-prev)<=maxSpeed*Dt+1e-12)) return false;
                prev=p;
            }
            return true;
        };
        if (!feasible(8)) {
            if (!plan.motion.brushDelta) return std::nullopt;
            bool fits=false;
            for (int ticks : {9,7,10,6,11,12}) {
                if (feasible(ticks)) { fits=true; break; }
            }
            if (!fits) return std::nullopt;
        }
        auto ballState=initial;
        auto a=path[0];
        for (int j=1;j<i;++j) {
            const auto b=plan.sample(path[j],j);
            auto free=ballState;
            const auto prior=ball::advance(free,model);
            if (prior.exhausted) return std::nullopt;
            if (prior.count) {
                if (!detail::distantBounce(ballState,prior,a,b,gear)) return std::nullopt;
            } else if (sweepFlight(ballState,free,a,b,Dt,gear).hit) return std::nullopt;
            ballState=free;
            a=b;
        }
        return plan;
    }
    return std::nullopt;
}

} // namespace tt::paddle
