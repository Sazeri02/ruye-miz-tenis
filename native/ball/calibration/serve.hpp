#pragma once

#include "ball/trajectory.hpp"

namespace tt::ball::calibration {

// Classify the unopposed flight following the first receiver bounce.
// The command, the first landing depth and the second landing are three
// different measurements. A near-net first bounce can still carry long.
enum class Carry { invalid, doubleBounce, longBall, wide, net, crossedBack, unresolved };

struct Receive {
    Carry carry = Carry::invalid;
    double apexY{}; // tick-sampled lower bound
    Contact next{}; // second contact on the receiving half, if any
};

inline Receive receive(State b, const Model& model = {}) {
    if (!detail::valid(b) || b.position.z==0 || b.position.y<tableY ||
        b.velocity.y<=0) return {};
    const double side = b.position.z>0 ? 1 : -1;
    double apex = b.position.y;
    for (int i=0; i<2*Hz; ++i) {
        const auto r = advance(b,model);
        if (r.exhausted || !detail::valid(b)) return {};
        if (r.count) {
            auto c = r.contacts[0];
            c.seconds += i*fixedStep;
            if (c.kind!=Impact::Table) return {Carry::net,apex,c};
            return {side*c.centre.z>0 ? Carry::doubleBounce : Carry::crossedBack,apex,c};
        }
        apex = std::max(apex,b.position.y);
        if (side*b.position.z<=0) return {Carry::crossedBack,apex};
        if (b.position.y<tableY && b.velocity.y<0)
            return {std::abs(b.position.z)>halfLength ? Carry::longBall : Carry::wide,apex};
    }
    return {Carry::unresolved,apex};
}
} // namespace tt::ball::calibration
