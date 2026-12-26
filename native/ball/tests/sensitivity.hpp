#pragma once

#include "ball/calibration/angles.hpp"
#include "paddle/paddle.hpp"

namespace sensitivity {
using namespace tt::ball;

// Translate both pose endpoints so the vertical blade speed changes
// while the centre at impact stays fixed. Re-sweep rather than editing
// the outgoing ball. Admit only the original contact point and time.
inline tt::paddle::Contact vertical(const State& incoming, const State& freeEnd,
                                    tt::PlayerState a, tt::PlayerState b,
                                    const tt::paddle::Contact& reference, double delta) {
    a.paddle.y -= delta*reference.time;
    b.paddle.y += delta*(fixedStep-reference.time);
    const auto c = tt::paddle::sweepFlight(incoming,freeEnd,a,b);
    if (!c.hit || std::abs(c.time-reference.time)>1e-8 ||
        norm(c.point-reference.point)>1e-7) return {};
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
