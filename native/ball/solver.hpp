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
};

struct Model {
    Air air{};
    Surface table{0.9066413476588233, 0.18};
    Surface mesh{0.12, 0.38};
    Surface tape{0.36, 0.24};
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

struct Hit {
    double time = std::numeric_limits<double>::infinity();
    Impact kind{};
    Vector normal{}, centre{};
};

// Search the minimum squared distance on the entire substep before looking
// for first contact. Endpoints alone can both be outside a crossed collider.
// Projection onto the finite rectangle includes cylindrical rims and corners.
inline Hit sweep(State start, State end, double dt, const Air& air,
                 const Rectangle& rect, bool isTable) {
    if (!rect.overlaps(start.position, end.position, radius + 0.001)) return {};
    if (isTable && start.position.y < tableY) return {}; // no legal underside bounce
    auto delta = [&](State b) { return b.position - rect.nearest(b.position); };
    auto gap = [&](State b) { const auto d = delta(b); return dot(d,d)-radius*radius; };
    double t = 0;
    State at = start;
    if (gap(start) > 0) {
        double hi = dt;
        if (gap(end) > 0) {
            if (dot(delta(end),end.velocity) <= 0) return {};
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
                State b = flight(start,mid,air);
                if (dot(delta(b),b.velocity) < 0) lo = mid;
                else hi = mid;
            }
            if (gap(flight(start,hi,air)) >= 0) return {};
        }
        // Newton on signed clearance converges in one iteration for a
        // plane in uniform motion. Preserve a bracket for curved/grazing hits.
        double lo = 0;
        for (int i=0; i<40; ++i) {
            const Vector d = delta(at);
            const double length = norm(d);
            const double approach = -dot(d,at.velocity);
            if (approach > 0 && std::abs(length-radius) < 1e-13) break;
            if (length > radius) lo = t;
            else hi = t;
            const double trial = approach > 0 ? t+(length-radius)*length/approach : hi;
            t = (i<10 && trial > lo && trial < hi) ? trial : (lo+hi)*0.5;
            at = flight(start,t,air);
        }
    }
    Vector d = delta(at);
    const double length = norm(d);
    if (length <= 1e-12 || dot(d,at.velocity) >= 0 || (isTable && d.y <= 0)) return {};
    Vector n = d*(1/length);
    const auto point = rect.nearest(at.position);
    auto kind = isTable ? Impact::Table : (point.y == netY ? Impact::Tape : Impact::Net);
    return {t, kind, n, point + n*(radius+1e-9)};
}

inline void resolve(State& b, Vector n, Surface surface) {
    const double vn = dot(b.velocity,n);
    const Vector arm = n * (-radius);
    const Vector slip = b.velocity - n*vn + cross(b.spin,arm);
    // Delta velocity from unit tangential impulse/mass is 1 + mR^2/I.
    // I = (2/3) mR^2 for a thin shell. Stop at rolling contact or the
    // Coulomb sliding limit, whichever comes first.
    const double normal = -(1 + surface.restitution) * vn;
    const double speed = norm(slip);
    const Vector tangent = speed > 0 ? slip * -std::min(0.4, surface.friction*normal/speed)
                                    : Vector{};
    b.velocity = b.velocity + n*normal + tangent;
    b.spin = b.spin + cross(arm,tangent) * (1.5/(radius*radius));
}

// Impacts that would rebound less than ~46 micrometres transition to
// sustained support. Do not report resting reaction forces as new bounces.
inline constexpr double settleSpeed = 0.03;
inline bool supported(const State& b, const Rectangle& rect) {
    const auto d = b.position - rect.nearest(b.position);
    return d.x == 0 && d.z == 0 && std::abs(d.y-radius) < 2e-9
        && b.velocity.y == 0;
}

inline void support(State& b, double height, double friction) {
    if (b.velocity.y >= 0) return; // aerodynamic lift can break contact
    resolve(b,{0,1,0},{0,friction});
    b.position.y = height + radius;
}

} // namespace detail

// Fixed tick in the game. Shorter intervals allow the engine to split at a
// paddle impact. Each sweep integrates the unused portion after the impulse.
inline Result advance(State& b, const Model& m = {}, double dt = fixedStep) {
    Result out{};
    if (!(dt > 0 && dt <= fixedStep)) { out.exhausted = true; return out; }
    double elapsed = 0;
    while (elapsed < dt) {
        const double step = std::min(dt-elapsed, fixedStep*0.5);
        const bool rolling = detail::supported(b,detail::table);
        const bool balanced = detail::supported(b,detail::net);
        State end = flight(b,step,m.air);
        if (rolling) detail::support(end,tableY,m.table.friction);
        if (balanced) detail::support(end,netY,m.tape.friction);
        auto hit = rolling ? detail::Hit{} : detail::sweep(b,end,step,m.air,detail::table,true);
        const auto net = balanced ? detail::Hit{} : detail::sweep(b,end,step,m.air,detail::net,false);
        if (net.time < hit.time) hit = net;
        if (hit.time > step) {
            b = end;
            elapsed += step;
            continue;
        }
        if (out.count == out.contacts.size()) { out.exhausted = true; break; }
        b = flight(b,hit.time,m.air);
        elapsed += hit.time;
        b.position = hit.centre;
        const Vector before = b.velocity;
        detail::resolve(b,hit.normal,hit.kind == Impact::Table ? m.table :
                        hit.kind == Impact::Net ? m.mesh : m.tape);
        if (hit.normal.y == 1 && b.velocity.y < detail::settleSpeed)
            b.velocity.y = 0;
        out.contacts[out.count++] = {hit.kind,elapsed,b.position,hit.normal,before,b.velocity};
    }
    return out;
}

} // namespace tt::ball
