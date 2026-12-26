#pragma once

#include "ball/trajectory.hpp"

namespace tt::ball::calibration {

// Classify the unopposed flight following the first receiver bounce.
// The command, the first landing depth and the second landing are three
// different measurements. A near-net first bounce can still carry long.
enum class Carry { invalid, doubleBounce, longBall, wide, net, crossedBack, unresolved };

struct EndLine {
    double seconds = -1; // absent if already past the line or blocked
    double height{};
    double tickHeight{};
    double vertical{};
};

struct Receive {
    Carry carry = Carry::invalid;
    double apexY{}; // tick-sampled lower bound
    Contact next{}; // next physical contact, if any
    EndLine line{};
};

inline Receive receive(State b, const Model& model = {}) {
    if (!detail::valid(b) || b.position.z==0 || b.position.y<tableY ||
        b.velocity.y<=0) return {};
    const double side = b.position.z>0 ? 1 : -1;
    double apex = b.position.y;
    EndLine line{};
    for (int i=0; i<2*Hz; ++i) {
        const auto start = b;
        const auto r = advance(b,model);
        if (r.exhausted || !detail::valid(b)) return {};
        const auto end = r.count ? r.contacts[0].centre : b.position;
        if (line.seconds<0 && side*start.position.z<halfLength &&
            side*end.z>=halfLength) {
            double lo = 0, hi = r.count ? r.contacts[0].seconds : fixedStep;
            for (int j=0; j<32; ++j) {
                const double mid = (lo+hi)*.5;
                State at{};
                if (!Trajectory(start,1,model).sample(mid,at)) return {};
                if (side*at.position.z<halfLength) lo = mid;
                else hi = mid;
            }
            State crossing{};
            if (!Trajectory(start,1,model).sample(hi,crossing)) return {};
            line = {i*fixedStep+hi,crossing.position.y,b.position.y,crossing.velocity.y};
        }
        if (r.count) {
            auto c = r.contacts[0];
            c.seconds += i*fixedStep;
            if (c.kind!=Impact::Table) return {Carry::net,apex,c,line};
            return {side*c.centre.z>0 ? Carry::doubleBounce : Carry::crossedBack,apex,c,line};
        }
        apex = std::max(apex,b.position.y);
        if (side*b.position.z<=0) return {Carry::crossedBack,apex,{},line};
        if (b.position.y<tableY && b.velocity.y<0)
            return {std::abs(b.position.z)>halfLength ? Carry::longBall : Carry::wide,apex,{},line};
    }
    return {Carry::unresolved,apex,{},line};
}
} // namespace tt::ball::calibration
