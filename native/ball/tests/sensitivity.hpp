#pragma once

#include "ball/calibration/angles.hpp"
#include "paddle/paddle.hpp"

namespace sensitivity {
using namespace tt::ball;

// Conservative table separation for a moving extruded ellipse. Bound
// rotation from the starting normal by the total swept angle. If no
// axis proves separation, withhold the result rather than assert overlap.
inline bool clearTable(const tt::PlayerState& a, const tt::PlayerState& b) {
    const auto& q = a.rotation;
    const auto& p = b.rotation;
    const double cosine = std::abs(q.x*p.x+q.y*p.y+q.z*p.z+q.w*p.w);
    const tt::paddle::Equipment blade{};
    const double r = std::max(blade.halfWidth,blade.halfHeight);
    const double swept = 2*std::hypot(r,blade.halfDepth)*
                         std::sqrt(std::max(0.,1-cosine*cosine));
    auto extent = [&](double n) {
        return blade.halfDepth*std::abs(n)+r*std::sqrt(std::max(0.,1-n*n))+swept+1e-8;
    };
    const double ny = 2*(q.y*q.z-q.x*q.w);
    const double nz = 1-2*(q.x*q.x+q.y*q.y);
    const double above = std::min(a.paddle.y,b.paddle.y)-tableY;
    const double behind = -halfLength-std::max(a.paddle.z,b.paddle.z);
    if (!(above>extent(ny) || behind>extent(nz))) return false;
    if (!blade.includeHandle) return true;
    // The shaft points along local -Y. Bound its support separately
    // towards world -Y and +Z, allowing different axes for the head.
    const double uy = 1-2*(q.x*q.x+q.z*q.z);
    const double uz = 2*(q.y*q.z+q.x*q.w);
    const double sweptGrip = 2*std::hypot(.186,.0181)*
                             std::sqrt(std::max(0.,1-cosine*cosine));
    auto grip = [&](double component) {
        return std::max(.066*component,.186*component)+sweptGrip+1e-8+
               .0181*std::sqrt(std::max(0.,1-component*component));
    };
    return above>grip(uy) || behind>grip(-uz);
}

// Translate both pose endpoints so the blade speed changes
// while the centre at impact stays fixed. Re-sweep rather than editing
// the outgoing ball. Admit only the original contact point and time.
inline tt::paddle::Contact translate(const State& incoming, const State& freeEnd,
                                    tt::PlayerState a, tt::PlayerState b,
                                    const tt::paddle::Contact& reference, Vector delta) {
    a.paddle = a.paddle-delta*reference.time;
    b.paddle = b.paddle+delta*(fixedStep-reference.time);
    if (!clearTable(a,b)) return {};
    const auto c = tt::paddle::sweepFlight(incoming,freeEnd,a,b);
    if (!c.hit || std::abs(c.time-reference.time)>1e-8 ||
        norm(c.point-reference.point)>1e-7) return {};
    return c;
}

inline tt::paddle::Contact vertical(const State& incoming, const State& freeEnd,
                                    tt::PlayerState a, tt::PlayerState b,
                                    const tt::paddle::Contact& reference, double delta) {
    return translate(incoming,freeEnd,a,b,reference,{0,delta,0});
}

// Open a far-side blade about the X axis through the ball centre.
// The blade's material contact point changes. The incoming ball and
// contact instant must agree with the original after the new sweep.
inline tt::paddle::Contact openFace(const State& incoming, const State& freeEnd,
                                   tt::PlayerState a, tt::PlayerState b,
                                   const tt::paddle::Contact& reference,
                                   double delta, int degrees) {
    const double rad = -degrees*3.141592653589793/180;
    const double co = std::cos(rad/2), si = std::sin(rad/2);
    const auto rotate = [&](tt::Quat q) -> tt::Quat {
        return {co*q.x+si*q.w,co*q.y-si*q.z,co*q.z+si*q.y,co*q.w-si*q.x};
    };
    a.rotation = rotate(a.rotation);
    b.rotation = rotate(b.rotation);
    const auto at = a.paddle+(b.paddle-a.paddle)*(reference.time/fixedStep);
    const auto arm = at-reference.outgoing.position;
    const Vector shift{0,(std::cos(rad)-1)*arm.y-std::sin(rad)*arm.z,
                         std::sin(rad)*arm.y+(std::cos(rad)-1)*arm.z};
    a.paddle = a.paddle+shift;
    b.paddle = b.paddle+shift;
    a.paddle.y -= delta*reference.time;
    b.paddle.y += delta*(fixedStep-reference.time);
    if (!clearTable(a,b)) return {};
    const auto c = tt::paddle::sweepFlight(incoming,freeEnd,a,b);
    if (!c.hit || std::abs(c.time-reference.time)>1e-8 ||
        norm(c.outgoing.position-reference.outgoing.position)>1e-7) return {};
    return c;
}

// Return a sampled landing count over independently perturbed
// post-impact flight parameters. Input motion is held constant.
inline int landings(const tt::paddle::Contact& c) {
    int count = 0;
    for (const auto& m : calibration::variations()) {
        const auto next = predictFirst(c.outgoing,2*tt::Hz,m);
        if (next.outcome==Outcome::failure) return -1;
        if (next.outcome==Outcome::contact && next.first.kind==Impact::Table &&
            next.first.centre.z*c.outgoing.position.z<0) ++count;
    }
    return count;
}

} // namespace sensitivity
