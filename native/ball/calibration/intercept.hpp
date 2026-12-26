#pragma once

#include "ball/calibration/serve.hpp"
#include "paddle/paddle.hpp"

namespace tt::ball::calibration {

// Necessary geometric condition only. The blade may assume any lateral
// position and height. Actual range and timing can be smaller.
struct Intercept {
    bool bounded{};
    double deepestCentre{};
    double maxSeconds{};
};

// Set minAbsNormalZ only if that lower bound applies to the absolute
// unit face-normal Z component throughout the entire approach interval.
// Zero permits arbitrary orientations, one a face parallel to the net.
inline Intercept intercept(const State& after, const Receive& r, double depth,
                           const paddle::Equipment& blade={}, const Air& air={},
                           double minAbsNormalZ=0) {
    if (r.carry!=Carry::doubleBounce || !detail::valid(after) || !(depth>0)
        || !(minAbsNormalZ>=0 && minAbsNormalZ<=1)
        || !std::isfinite(depth+blade.halfWidth+blade.halfHeight+blade.halfDepth)
        || !(air.drag>=0 && air.density>=0 && air.maxLift>=0)
        || !(r.next.seconds>0) || after.position.y<tableY ||
        !(blade.halfWidth>0 && blade.halfHeight>0 && blade.halfDepth>0)) return {};
    const double side = after.position.z<0 ? -1. : 1.;
    const double speed2 = dot(after.velocity,after.velocity)+2*gravity*(after.position.y-tableY);
    const double accelerationLimit = .5*air.density*area/mass*(air.drag+air.maxLift)*speed2;
    const double minimum = side*after.velocity.z-accelerationLimit*r.next.seconds;
    if (!(minimum>0)) return {}; // Cannot prove monotone travel.
    // Support of an extruded elliptical face along Z. Replace the
    // ellipse with its containing disc, then maximize over permitted
    // normals. The maximum occurs at the unconstrained peak or the
    // lower endpoint if that peak is excluded.
    double radial = std::max(blade.halfWidth,blade.halfHeight);
    double axial = blade.halfDepth;
    if (blade.includeHandle) {
        // The local -Y grip extends 107 mm beyond the lower head.
        // The 18.1 mm band also encloses the tapered shaft. Enclose
        // the union in one cylinder centred on the head for all rolls.
        radial = std::max(radial,std::hypot(blade.halfHeight+.107,.0181));
        axial = std::max(axial,.73*.0181);
    }
    const double c = std::max(minAbsNormalZ,axial/std::hypot(radial,axial));
    const double reach = radius+axial*c+radial*std::sqrt(1-c*c);
    const double deepest = side*r.next.centre.z+reach;
    // Once within range the centre must keep moving towards the end
    // at least at the lower speed until the last possible contact.
    return {true,deepest,std::clamp((deepest-depth)/minimum,0.,r.next.seconds)};
}

} // namespace tt::ball::calibration
