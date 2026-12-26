#pragma once

#include "ball/calibration/serve.hpp"
#include "paddle/paddle.hpp"

namespace tt::ball::calibration {

// Necessary geometric condition only. The blade may assume any orientation,
// at any lateral position and height. Actual range and timing can be smaller.
struct Intercept {
    bool bounded{};
    double deepestCentre{};
    double maxSeconds{};
};

inline Intercept intercept(const State& after, const Receive& r, double depth,
                           const paddle::Equipment& blade={}, const Air& air={}) {
    if (r.carry!=Carry::doubleBounce || !detail::valid(after) || !(depth>0)
        || !std::isfinite(depth+blade.halfWidth+blade.halfHeight+blade.halfDepth)
        || !(air.drag>=0 && air.density>=0 && air.maxLift>=0)
        || !(r.next.seconds>0) || after.position.y<tableY ||
        !(blade.halfWidth>0 && blade.halfHeight>0 && blade.halfDepth>0)) return {};
    const double side = after.position.z<0 ? -1. : 1.;
    const double speed2 = dot(after.velocity,after.velocity)+2*gravity*(after.position.y-tableY);
    const double accelerationLimit = .5*air.density*area/mass*(air.drag+air.maxLift)*speed2;
    const double minimum = side*after.velocity.z-accelerationLimit*r.next.seconds;
    if (!(minimum>0)) return {}; // Cannot prove monotone travel.
    const double reach = radius+std::hypot(blade.halfDepth,
                                            std::max(blade.halfWidth,blade.halfHeight));
    const double deepest = side*r.next.centre.z+reach;
    // Once within range the centre must keep moving towards the end
    // at least at the lower speed until the last possible contact.
    return {true,deepest,std::clamp((deepest-depth)/minimum,0.,r.next.seconds)};
}

} // namespace tt::ball::calibration
