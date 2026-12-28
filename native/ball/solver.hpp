#pragma once

#include "flight.hpp"
#include <algorithm>
#include <array>
#include <limits>

namespace tt::ball {

inline constexpr double halfWidth = 0.7625;
inline constexpr double halfLength = 1.37;
inline constexpr double tableY = 0.76;
inline constexpr double netY = tableY + 0.1525;
inline constexpr double netX = halfWidth + 0.1525;
inline constexpr double fixedStep = tt::Dt;

struct Surface {
    double restitution;
    double friction;
    double compressionLoss{}; // restitution drop per (m/s)^2 above drop speed
    double slipSlope{};       // change in friction per m/s of signed slip
};

struct Model {
    Air air{};
    Surface table{0.9066413476588233, 0.2526, 0.00235, 0.00396};
    Surface mesh{0.12, 0.38};
    // Model assumption: cord compression reduces normal restitution
    // from .36 to .27 over the existing 7 m/s excess-speed range.
    // Fast tangential travel alone does not load the cord.
    Surface tape{0.36, 0.24, 0.09/(7.*7.)};
};

enum class Impact { Table, Net, Tape };

struct Contact {
    Impact kind{};
    double seconds{}; // offset within this step
    Vector centre{}, normal{};
    Vector incoming{}, outgoing{};
};

struct Result {
    std::array<Contact, 8> contacts{};
    unsigned count{};
    bool exhausted{};
};

namespace detail {

inline bool valid(const BallState& b) {
    return std::isfinite(dot(b.position,b.position))
        && std::isfinite(dot(b.velocity,b.velocity))
        && std::isfinite(dot(b.spin,b.spin));
}

struct Rectangle {
    Vector lo, hi;

    Vector nearest(Vector p) const {
        return {std::clamp(p.x, lo.x, hi.x), std::clamp(p.y, lo.y, hi.y),
                std::clamp(p.z, lo.z, hi.z)};
    }

    bool overlaps(Vector a, Vector b, double pad) const {
        return std::min(a.x,b.x) <= hi.x + pad && std::max(a.x,b.x) >= lo.x - pad
            && std::min(a.y,b.y) <= hi.y + pad && std::max(a.y,b.y) >= lo.y - pad
            && std::min(a.z,b.z) <= hi.z + pad && std::max(a.z,b.z) >= lo.z - pad;
    }
};

inline constexpr Rectangle table{{-halfWidth,tableY,-halfLength},{halfWidth,tableY,halfLength}};
inline constexpr Rectangle net{{-netX,tableY,0},{netX,netY,0}};

// The rendered binding runs 15 mm below the cord (src/arena/table.ts).
// Approximate load transfer to the cord by smoothly blending the existing
// materials. Keep the finite contact geometry and event kinds independent.
inline constexpr double bindingHeight = .015;
inline Surface netSurface(const Model& m, double y) {
    if (y >= netY) return m.tape;
    if (y <= netY-bindingHeight) return m.mesh;
    const double u = (y-(netY-bindingHeight))/bindingHeight;
    const double weight = u*u*(3-2*u);
    const auto blend = [weight](double a, double b) { return a+(b-a)*weight; };
    return {blend(m.mesh.restitution,m.tape.restitution),
            blend(m.mesh.friction,m.tape.friction),
            blend(m.mesh.compressionLoss,m.tape.compressionLoss),
            blend(m.mesh.slipSlope,m.tape.slipSlope)};
}

inline constexpr double separation = 1e-9;
inline constexpr double contactTolerance = 1e-12;
inline constexpr double normalTolerance = 1e-10;
inline constexpr double rootTolerance = 1e-13;

struct Hit {
    double time = std::numeric_limits<double>::infinity();
    Impact kind{};
    Vector normal{}, centre{};
};

inline double gapAcceleration(const State& b, Vector n, const Rectangle& rect, const Air& air);

// A shallow approach amplifies root error in time. At the table/mesh
// seam the normals are orthogonal, so either projected centre also
// gives the uncorrected distance to the other surface. Check the
// spatial error as well to keep closely spaced fast hits distinct.
inline bool coincident(const Hit& top, const Hit& mesh) {
    if (std::abs(top.time-mesh.time)>1e-11) return false;
    const double tableGap = norm(mesh.centre-table.nearest(mesh.centre))-radius;
    const double netGap = std::abs(top.centre.z)-radius;
    return std::min(std::abs(tableGap),std::abs(netGap))<=2*rootTolerance;
}

// Search the minimum squared distance on the entire substep before looking
// for first contact. Endpoints alone can both be outside a crossed collider.
// Projection onto the finite rectangle includes cylindrical rims and corners.
template<class Path>
inline Hit sweepSpan(State start, State end, double dt, const Air& air,
                 const Rectangle& rect, bool isTable, const Path& path) {
    if (!rect.overlaps(start.position, end.position, radius + 0.001)) return {};
    // An around-the-table return can rise past surface height before
    // reaching the rim. Check the height at first touch, including
    // a possible apex between two samples below the top.
    if (isTable && start.position.y<tableY && end.position.y<tableY &&
        !(start.velocity.y>0 && end.velocity.y<0)) return {};
    auto delta = [&](State b) { return b.position - rect.nearest(b.position); };
    auto gap = [&](State b) { const auto d = delta(b); return dot(d,d)-radius*radius; };
    double t = 0;
    State at = start;
    // A separating or tangent start is not an incoming impact, but
    // gravity or lift can bring the ball back within this same interval.
    if (gap(start) > 0 || dot(delta(start),start.velocity)>=0) {
        double hi = dt;
        // The root may be reported a fraction of a picometre outside
        // the surface. Reintegrating precisely to that time must include
        // the same impact when splitting the tick at an engine boundary.
        const double endRate = dot(delta(end),end.velocity);
        constexpr double endpointTolerance = 2*radius*contactTolerance;
        if (gap(end) > (endRate < 0 ? endpointTolerance : 0)) {
            if (endRate <= 0) return {};
            // An outward-moving ball cannot return through its initial
            // separating plane if even maximal deceleration is insufficient.
            const auto d0 = delta(start);
            const double speedBound = norm(start.velocity) + gravity*dt;
            const double accelBound = gravity + 0.5*air.density*area/mass
                * (air.drag+air.maxLift)*speedBound*speedBound;
            if (dot(d0,start.velocity) > norm(d0)*accelBound*dt) return {};
            // The squared distance derivative has the sign of d dot v.
            double lo = 0;
            for (int i=0; i<24; ++i) {
                double mid = (lo+hi)*0.5;
                State b = path(mid);
                if (dot(delta(b),b.velocity) < 0) lo = mid;
                else hi = mid;
            }
            if (gap(path(hi)) >= 0) return {};
        }
        // Newton on signed clearance converges in one iteration for a
        // plane in uniform motion. Preserve a bracket for curved/grazing hits.
        double lo = 0;
        for (int i=0; i<40; ++i) {
            const Vector d = delta(at);
            const double length = norm(d);
            const double approach = -dot(d,at.velocity);
            if (approach > 0 && std::abs(length-radius) < rootTolerance) break;
            if (t == 0 || length > radius) lo = t;
            else hi = t;
            const double trial = approach > 0 ? t+(length-radius)*length/approach : hi;
            t = (i<10 && trial > lo && trial <= hi) ? trial : (lo+hi)*0.5;
            at = path(t);
        }
    }
    Vector d = delta(at);
    const double length = norm(d);
    // A roundoff-sized inward velocity after projection can coincide
    // with outward acceleration. This is release, not a new impact.
    const double closing = t==0 ? normalTolerance : 0.;
    const double approach = -dot(d,at.velocity);
    if (length<=contactTolerance || approach<=length*closing) return {};
    const Vector n = d*(1/length);
    // The vertical side is outside the playing surface. At a steep
    // grazing angle a picometre of radial root error can mean a much
    // larger uncertainty in height. Project it along the incoming path
    // so an equator hit cannot become a legal bounce by rounding up.
    if (isTable) {
        if (d.y<=contactTolerance || d.y*approach<=contactTolerance*length*(-at.velocity.y))
            return {};
        // A ball coming from underneath can already overlap the rim
        // and even pass its apex before the next substep. Do not
        // manufacture an entry at the new boundary inside the rim.
        const bool rim = d.x!=0 || d.z!=0;
        if (rim && t==0 && length<radius-contactTolerance) return {};
        // Newton can stop a fraction of a picometre before an exact
        // tangent, while the radial speed is still inward. A convex
        // gap closes by v_n^2/(2a) before turning. Count only a
        // resolvable penetration, including at split-tick endpoints.
        if (rim && t>0) {
            const double a = gapAcceleration(at,n,rect,air);
            const double speed = approach/length;
            if (a>0 && speed*speed<=2*a*(length-radius+contactTolerance)) return {};
        }
    } else {
    // Close to tangency a Newton iterate (or a split endpoint) can be
    // within the root tolerance and still closing, yet never enter the
    // net. Compare the remaining clearance with the local stopping
    // distance v_n²/(2a) on the curved rim, including gravity and lift.
    constexpr double roundoff = 8*std::numeric_limits<double>::epsilon();
    if ((d.x!=0 || d.y!=0) && length>=radius-roundoff) {
        const double vn = dot(n,at.velocity);
        const double a = gapAcceleration(at,n,rect,air);
        if (a>0 && vn*vn <= 2*a*(length-radius+roundoff)) return {};
        }
    }
    const auto point = rect.nearest(at.position);
    auto kind = isTable ? Impact::Table : (point.y == netY ? Impact::Tape : Impact::Net);
    return {t, kind, n, point + n*(radius+separation)};
}

// On a rim the outward normal rotates. Shorten integration there to
// resolve when inward acceleration stops supplying the centripetal
// acceleration. A flat face does not need this refinement.
inline bool onRim(Vector p, const Rectangle& rect) {
    const auto d = p-rect.nearest(p);
    return d.x!=0 || (rect.lo.y!=rect.hi.y ? d.y!=0 : d.z!=0);
}

// A ball rising onto the table or curving onto the net can clip a
// rim, separate and approach the face again within the same step.
// Check the first leg before an inward final velocity can mask it.
template<class Path>
inline Hit sweep(State start, State end, double dt, const Air& air,
                 const Rectangle& rect, bool isTable, const Path& path) {
    // A corner becomes a straight rim when one horizontal coordinate
    // enters the playing area. Losing that curvature can turn the gap
    // rate inward again even while the ball is still rising. Search the
    // spherical part first so a later rim approach cannot hide the clip.
    if (isTable && std::abs(start.position.x)>halfWidth &&
        std::abs(start.position.z)>halfLength &&
        (std::abs(end.position.x)<=halfWidth || std::abs(end.position.z)<=halfLength)) {
        const Vector corner = rect.nearest(start.position);
        const auto first = sweepSpan(start,end,dt,air,{corner,corner},true,path);
        // Only the outward quadrant of the sphere belongs to this corner.
        if (first.time<=dt && first.normal.x*corner.x>=0 && first.normal.z*corner.z>=0)
            return first;
    }
    const double sign = start.position.z<0 ? -1. : 1.;
    const auto outward = [&](const State& b) { return isTable ? b.velocity.y : sign*b.velocity.z; };
    const auto plane = isTable ? start.position.y-tableY : std::abs(start.position.z);
    if (plane>=0 && plane<radius && outward(start)>0 && outward(end)<0 &&
        onRim(start.position,rect) && rect.overlaps(start.position,end.position,radius+.001)) {
        double lo = 0, hi = dt;
        for (int i=0; i<36; ++i) {
            const double mid = (lo+hi)*.5;
            if (outward(path(mid))>0) lo = mid;
            else hi = mid;
        }
        if (lo>0) {
            const auto first = sweepSpan(start,path(lo),lo,air,rect,isTable,path);
            if (first.time<=lo) return first;
        }
    }
    return sweepSpan(start,end,dt,air,rect,isTable,path);
}

inline void resolve(State& b, Vector n, Surface surface) {
    const double vn = dot(b.velocity,n);
    const Vector arm = n * (-radius);
    const Vector travel = b.velocity - n*vn;
    const Vector slip = travel + cross(b.spin,arm);
    // Preserve the 30 cm drop calibration. Bound empirical corrections
    // outside the normal speeds and slip rates of the reference shots.
    const double excess = std::clamp(-vn-2.38,0.0,7.0);
    const double restitution = std::max(0.0,surface.restitution-surface.compressionLoss*excess*excess);
    // Positive when sliding along travel, negative when overspin drives
    // the bottom of the ball backwards. Fade the axis near vertical drops.
    const double directed = dot(travel,slip)/std::max(1.0,norm(travel));
    const double friction = std::max(0.0,surface.friction+surface.slipSlope*std::clamp(directed,-14.,14.));
    // Delta velocity from unit tangential impulse/mass is 1 + mR^2/I.
    // I = (2/3) mR^2 for a thin shell. Stop at rolling contact or the
    // Coulomb sliding limit, whichever comes first.
    const double normal = -(1 + restitution) * vn;
    const double speed = norm(slip);
    const Vector tangent = speed > 0 ? slip * -std::min(0.4, friction*normal/speed)
                                    : Vector{};
    b.velocity = b.velocity + n*normal + tangent;
    b.spin = b.spin + cross(arm,tangent) * (1.5/(radius*radius));
}

// Impacts that would rebound less than ~46 micrometres transition to
// sustained support. Do not report resting reaction forces as new bounces.
inline constexpr double settleSpeed = 0.03;
// Normal acceleration of the free signed gap just after removing a
// small rebound. Only motion around the rim turns the normal. Motion
// parallel to a straight edge contributes no centripetal term.
inline double gapAcceleration(const State& b, Vector n, const Rectangle& rect, const Air& air) {
    const auto t = b.velocity-n*dot(b.velocity,n);
    const auto p = b.position;
    const auto curved = [](double x, double v, double lo, double hi) {
        return x<lo || x>hi || (x==lo && v<0) || (x==hi && v>0) ? v*v : 0.;
    };
    const double turn = curved(p.x,t.x,rect.lo.x,rect.hi.x)
                      + curved(p.y,t.y,rect.lo.y,rect.hi.y)
                      + curved(p.z,t.z,rect.lo.z,rect.hi.z);
    return dot(acceleration(t,b.spin,air),n)+turn/radius;
}

inline bool supported(const State& b, const Rectangle& rect, const Air& air) {
    const auto d = b.position - rect.nearest(b.position);
    if (std::abs(dot(d,d)-radius*radius) > 2*radius*2e-9) return false;
    // Roundoff from a curved rim projection can leave a residual velocity.
    return std::abs(dot(b.velocity,d)) < radius*normalTolerance
        && dot(d,acceleration(b.velocity,b.spin,air))<=0;
}

// Near rolling, drag and spin decay can reverse local slip during a
// support step. Applying all friction at its end then uses the wrong
// tangent. Refine only if the estimated slip change is appreciable.
inline double slipInterval(const State& b, const Rectangle& rect, double friction,
                         const Air& air, double dt) {
    const Vector n = (b.position-rect.nearest(b.position))*(1/radius);
    const Vector rim = cross(b.spin,n)*(-radius);
    const Vector slip = b.velocity + rim;
    const Vector a = acceleration(b.velocity,b.spin,air);
    const double normal = dot(a,n);
    if (normal>=0 || friction<=0) return dt;
    const double drift = norm(a-n*normal-rim*air.spinDecay);
    const double speed = norm(slip);
    const double deceleration = -2.5*friction*normal;
    if (drift*dt>1e-4 && (drift+deceleration)*dt*4>speed)
        return std::min(dt,fixedStep/64);
    // On a flat table with little external drift the rolling threshold
    // can fall inside the step. End the sliding impulse there to avoid
    // spreading its displacement over the subsequent no-slip interval.
    if (rect.lo.y==rect.hi.y && !onRim(b.position,rect) && std::abs(b.position.z)>radius &&
        speed>drift*dt && speed<deceleration*dt) {
        const double stop = speed/deceleration;
        if (stop>1e-9) return stop;
    }
    return dt;
}

// Resolve support up to the edge of a flat face. Otherwise a substep
// whose endpoint is beyond the rim drops the entire normal impulse.
// Ignore the normal coordinate of each zero-thickness rectangle.
inline double faceExit(const State& start, const State& end, double dt,
                       const Rectangle& rect, const Air& air) {
    const auto inside = [&](Vector p) {
        return p.x>=rect.lo.x && p.x<=rect.hi.x &&
               (rect.lo.y==rect.hi.y || (p.y>=rect.lo.y && p.y<=rect.hi.y)) &&
               (rect.lo.z==rect.hi.z || (p.z>=rect.lo.z && p.z<=rect.hi.z));
    };
    if (inside(end.position) || !inside(start.position)) return dt;
    double lo = 0, hi = dt;
    for (int i=0; i<42; ++i) {
        const double mid = (lo+hi)*0.5;
        if (inside(flight(start,mid,air).position)) lo = mid;
        else hi = mid;
    }
    // At the boundary already. Allow the next step to leave the surface.
    return lo>1e-13 ? lo : dt;
}

// A shallow rebound can clear the finite face before returning to
// tabletop height. Use a lower bound on time aloft and on travel
// towards either edge in that time. Keep the original impulse when
// an early exit is guaranteed, even below the settling threshold.
inline bool leavesTable(const State& b, const Air& air) {
    const double up = b.velocity.y;
    if (!(up>0)) return false;
    const double horizon = 2*up/gravity;
    const double speed = norm(b.velocity)+gravity*horizon;
    const double aero = .5*air.density*area/mass*(air.drag+air.maxLift)*speed*speed;
    const double t = 2*up/(gravity+aero);
    const double loss = .5*aero*t*t;
    auto exits = [&](double p, double v, double extent) {
        return std::abs(p+t*v)>extent+loss;
    };
    if (exits(b.position.x,b.velocity.x,halfWidth) ||
        exits(b.position.z,b.velocity.z,halfLength)) return true;

    // Near an edge, a worst-case downward lift can be overly pessimistic.
    // Check the actual arc for two ticks only. This query never consumes
    // time or changes the caller's integration clock.
    constexpr double dt = fixedStep*.5;
    const double reach = (norm(b.velocity)+gravity*4*dt)*4*dt;
    if (std::abs(b.position.x)+reach<halfWidth &&
        std::abs(b.position.z)+reach<halfLength) return false;
    State at = b;
    for (int i=0; i<4; ++i) {
        const auto end = flight(at,dt,air);
        if (std::abs(end.position.x)>halfWidth || std::abs(end.position.z)>halfLength) {
            const auto exit = faceExit(at,end,dt,table,air);
            return flight(at,exit,air).position.y>tableY+radius+separation;
        }
        if (end.position.y<=tableY+radius) break;
        at = end;
    }
    return false;
}

inline void support(State& b, Vector origin, const Rectangle& rect, double friction,
                    const Air& air) {
    const auto point = rect.nearest(b.position);
    const auto d = b.position-point;
    const double distance = norm(d);
    if (distance > radius+1e-14 || distance == 0) return; // detached, e.g. rolling off a rim
    const Vector n = d*(1/distance);
    const double vn = dot(b.velocity,n);
    if (vn<0) {
        if (rect.lo.y==rect.hi.y) {
            // A support reaction does no work. Projection removes the
            // normal velocity and raises the ball against gravity. Correct
            // the change in squared speed before applying friction.
            const Vector travel = b.velocity-n*vn;
            const double work = vn*vn - 2*gravity*(radius-distance)*n.y;
            const Vector previous = origin-rect.nearest(origin);
            const Vector turn = n*dot(previous,n)-previous;
            const double length = norm(turn);
            // On the table, spin can press a fast ball against the rim
            // even with almost no motion around it. Exclude that pressure
            // when correcting speed around the rim. Drag is tangent here.
            const double lift = rect.lo.y==rect.hi.y ?
                dot(acceleration(travel,b.spin,air),n)+gravity*n.y : 0.;
            if (length>1e-14 && dot(previous,n)>0) {
                const Vector tangent = turn*(1/length);
                const double speed = dot(b.velocity,tangent);
                const double curved = work + 2*lift*(radius-distance);
                const double target = std::sqrt(std::max(0.,speed*speed+curved));
                if (speed>0)
                    b.velocity = b.velocity + tangent*std::clamp(target-speed,vn,-vn);
            }
            if (lift!=0) {
                // Restore the remaining energy along the entire tangent
                // velocity. Magnus changes direction but does no work.
                const Vector corrected = b.velocity-n*vn;
                const double speed = norm(corrected);
                const double target = std::sqrt(std::max(0.,dot(travel,travel)+work));
                if (speed>0)
                    b.velocity = b.velocity + corrected*(std::clamp(target-speed,vn,-vn)/speed);
            }
        } else {
            // A normal reaction on a stationary, smooth rim does no work.
            // The endpoint projection raises potential energy and removes
            // normal kinetic energy. Balance that difference in the tangent
            // plane before applying friction.
            const Vector previous = origin-rect.nearest(origin);
            const Vector turn = n*dot(previous,n)-previous;
            const double length = norm(turn);
            const double work = vn*vn - 2*gravity*(radius-distance)*n.y;
            const double vx = b.velocity.x;
            const bool cord = rect.lo.z==rect.hi.z && n.x==0 && previous.x==0 &&
                              n.y>0 && vx!=0 && air.density>0;
            double turningWork = 0;
            if (length>1e-14 && dot(previous,n)>0) {
                const Vector tangent = turn*(1/length);
                // Estimate normal lift from motion along the cord. Charging
                // its projection error to the transverse tangent can pin
                // a ball on the tape when that component reverses.
                double transfer = 0;
                if (cord) {
                    const auto axial = acceleration({vx,0,0},b.spin,air)+Vector{0,gravity,0};
                    transfer = 2*dot(axial,n)*(radius-distance);
                }
                const double speed = dot(b.velocity,tangent);
                if (speed>0) {
                    const double target = std::sqrt(std::max(0.,speed*speed+work+transfer));
                    const double change = std::clamp(target-speed,vn,-vn);
                    b.velocity = b.velocity + tangent*change;
                    turningWork = change*(2*speed+change);
                }
            }
            // Restore only the residual energy in X. Pure axial travel has
            // no turning tangent, even under substantial Magnus pressure.
            if (cord) {
                const double target = std::copysign(std::sqrt(std::max(0.,vx*vx+work-turningWork)),vx);
                b.velocity.x += std::clamp(target-vx,vn,-vn);
            }
        }
        resolve(b,n,{0,friction});
    }
    b.position = point + n*radius;
}

// At the table/mesh seam each friction reaction changes the load on
// the other face. Solve both from the same unconstrained velocity.
// Replacing the previous impulse avoids charging friction twice.
inline bool seam(const State& b, double speed=normalTolerance) {
    return std::abs(b.position.x)<halfWidth
        && std::abs(b.position.y-tableY-radius)<2e-9
        && std::abs(std::abs(b.position.z)-radius)<2e-9
        && std::abs(b.velocity.y)<speed && std::abs(b.velocity.z)<speed;
}

inline void seamSupport(State& b, double dt, const Model& m) {
    const double side = b.position.z<0 ? -1. : 1.;
    const Vector up{0,1,0}, outward{0,0,side};
    const State free = b;
    Vector meshV{}, meshW{};
    for (int i=0; i<24; ++i) {
        State a{free.position,free.velocity+meshV,free.spin+meshW};
        if (a.velocity.y<0) resolve(a,up,{0,m.table.friction});
        b.velocity = a.velocity-meshV;
        b.spin = a.spin-meshW;
        const Vector v = b.velocity, w = b.spin;
        if (side*v.z<0) resolve(b,outward,{0,m.mesh.friction});
        const auto change = b.velocity-a.velocity;
        meshV = b.velocity-v;
        meshW = b.spin-w;
        if (dot(change,change)<1e-24) break;
    }
    if (std::abs(b.velocity.y)<1e-10) b.velocity.y = 0;
    if (std::abs(b.velocity.z)<1e-10) b.velocity.z = 0;
    // Both reactions contribute to the same lateral displacement. Use
    // the converged impulse, never a sum of intermediate iterations.
    const double x = free.position.x+(b.velocity.x-free.velocity.x)*dt*.5;
    if (std::abs(x)<halfWidth) b.position.x = x;
    b.position.y = tableY+radius+std::max(0.,b.velocity.y)*dt*.5;
    b.position.z = side*(radius+std::max(0.,side*b.velocity.z)*dt*.5);
}

} // namespace detail

// Fixed tick in the game. Shorter intervals allow the engine to split at a
// paddle impact. Each sweep integrates the unused portion after the impulse.
inline Result advance(State& b, const Model& m = {}, double dt = fixedStep) {
    Result out{};
    if (!(dt > 0 && dt <= fixedStep)) { out.exhausted = true; return out; }
    double elapsed = 0;
    // A simultaneous mesh contact can remain at the exact end of dt.
    // Allow one zero-duration sweep, with the post-table velocity.
    bool recheck = false;
    while (elapsed < dt || recheck) {
        double step = std::clamp(dt-elapsed, 0., fixedStep*0.5);
        // Resolve transitions between one and two supports in the
        // distance a just-settling ball can cover in a tick.
        constexpr double band = detail::settleSpeed*fixedStep;
        if (std::abs(b.position.y-tableY-radius)<band &&
            std::abs(std::abs(b.position.z)-radius)<band &&
            std::abs(b.velocity.y)<detail::settleSpeed*2 &&
            std::abs(b.velocity.z)<detail::settleSpeed*2)
            step = std::min(step,fixedStep/32);
        const bool seam = detail::seam(b);
        const bool rolling = seam || detail::supported(b,detail::table,m.air);
        const bool onNet = seam || detail::supported(b,detail::net,m.air);
        // Under sustained spin pressure the mesh reaction changes
        // slip and lift together. Resolve that coupling more frequently
        // than a free flight. Only a supported ball takes this path.
        if (onNet) step = std::min(step,fixedStep/8);
        // Resolve changes in friction while crossing the binding, even
        // for a ball sliding down the mesh faster than 15 mm per substep.
        if (onNet && b.position.y<=netY &&
            b.position.y+std::max(0.,b.velocity.y*step)>=netY-detail::bindingHeight)
            step = std::min(step,fixedStep/64);
        // A ball lifting off the table can return to the rim within
        // one substep. Include both supported and just-separated starts.
        // Refine approaching free flight less than sustained contact.
        if (rolling || (b.position.y>=tableY && b.position.y<=tableY+radius+2*detail::separation)) {
           const double reach = (norm(b.velocity)+gravity*step)*step;
           if (std::abs(b.position.x)+reach>=halfWidth ||
               std::abs(b.position.z)+reach>=halfLength) {
               const double gap = norm(b.position-detail::table.nearest(b.position))-radius;
               if (rolling || std::abs(gap)<2*detail::separation)
                  step = std::min(step,fixedStep/128);
               else if (gap>0 && gap<reach)
                  step = std::min(step,fixedStep/4);
           }
        }
        if (onNet && detail::onRim(b.position,detail::net))
            step = std::min(step,fixedStep/32);
        if (step>fixedStep/64) {
            if (rolling)
                step = detail::slipInterval(b,detail::table,m.table.friction,m.air,step);
            if (onNet)
                step = detail::slipInterval(b,detail::net,detail::netSurface(m,b.position.y).friction,m.air,step);
        }
        const Vector origin = b.position;
        auto constrain = [&](State& at) {
            if (rolling) detail::support(at,origin,detail::table,m.table.friction,m.air);
            if (onNet) {
                const double midY = (origin.y+at.position.y)*.5;
                detail::support(at,origin,detail::net,detail::netSurface(m,midY).friction,m.air);
            }
        };
        // Integrate the tangential effect of a sustained reaction on
        // approach to the other face. Sample the same path during the
        // root search, otherwise a sliding ball can hit while separating.
        auto constrained = [&](State at, double time) {
            const auto v = at.velocity;
            constrain(at);
            const auto adjust = (at.velocity-v)*(.5*time);
            if (rolling && !detail::onRim(at.position,detail::table)) {
                if (std::abs(at.position.x+adjust.x)<halfWidth) at.position.x += adjust.x;
                if (std::abs(at.position.z+adjust.z)<halfLength) at.position.z += adjust.z;
            }
            if (onNet && !detail::onRim(at.position,detail::net)) {
                // X is common to both faces. Apply its correction once.
                if (!rolling && std::abs(at.position.x+adjust.x)<netX) at.position.x += adjust.x;
                if (at.position.y+adjust.y>tableY && at.position.y+adjust.y<netY)
                    at.position.y += adjust.y;
            }
            return at;
        };
        auto path = [&](double time) { return constrained(flight(b,time,m.air),time); };
        State end = flight(b,step,m.air);
        if (rolling || onNet) {
            const auto original = step;
            if (rolling) step = detail::faceExit(b,end,step,detail::table,m.air);
            if (onNet) step = std::min(step,detail::faceExit(b,end,original,detail::net,m.air));
            if (step < original) end = flight(b,step,m.air);
        }
        if (seam && std::abs(end.position.x)<=halfWidth) {
            detail::seamSupport(end,step,m);
        } else if (rolling || onNet) end = constrained(end,step);
        auto hit = rolling ? detail::Hit{} : detail::sweep(b,end,step,m.air,detail::table,true,path);
        const auto net = onNet ? detail::Hit{} : detail::sweep(b,end,step,m.air,detail::net,false,path);
        // Independent roots can differ by a few picoseconds at the
        // table/mesh seam. Preserve the table-first tie break, then
        // re-sweep the mesh after the table's friction impulse. Only
        // the flat mesh can coincide with a tabletop or edge contact.
        recheck = hit.time<=step && net.time<=step && detail::coincident(hit,net);
        if (recheck) {
            hit.time = std::max(hit.time,net.time);
            hit.centre.z = std::copysign(radius,net.normal.z);
        } else if (net.time < hit.time) hit = net;
        if (hit.time > step) {
            b = end;
            elapsed += step;
            continue;
        }
        if (out.count == out.contacts.size()) { out.exhausted = true; break; }
        b = path(hit.time);
        b.position = hit.centre;
        elapsed += hit.time;
        const Vector before = b.velocity;
        detail::resolve(b,hit.normal,hit.kind == Impact::Table ? m.table :
                        detail::netSurface(m,b.position.y));
        constrain(b);
        // Suppress a train of tiny impacts when spin or gravity holds
        // the ball against a surface. Preserve free motion away from it.
        const double separatingSpeed = dot(b.velocity,hit.normal);
        if ((rolling || onNet) && detail::seam(b,detail::settleSpeed)) {
            b.position.y = tableY+radius;
            b.position.z = std::copysign(radius,b.position.z);
            b.velocity.y = b.velocity.z = 0;
        } else if (separatingSpeed < detail::settleSpeed &&
            detail::gapAcceleration(b,hit.normal,hit.kind==Impact::Table ?
                                    detail::table : detail::net,m.air) < 0 &&
            // A normalized vertical component can round just below 1.
            !(hit.kind==Impact::Table && hit.normal.x==0 && hit.normal.z==0 &&
              detail::leavesTable(b,m.air))) {
            b.velocity = b.velocity - hit.normal*separatingSpeed;
            // Sustained contacts have no rebound. A separation bias here
            // lets a short split end inside the gap and duplicate the tap.
            b.position = b.position - hit.normal*detail::separation;
        }
        out.contacts[out.count++] = {hit.kind,elapsed,b.position,hit.normal,before,b.velocity};
    }
    return out;
}

} // namespace tt::ball
