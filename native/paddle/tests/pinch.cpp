#include "paddle/support.hpp"
#include "ball/solver.hpp"
#include <algorithm>
#include <cmath>
#include <cstdio>

namespace {
using namespace tt;
using namespace tt::ball;
struct Trace {
    bool complete{};
    int events{};
    double residual{};
};

double energy(const BallState& s) {
    return mass*(.5*dot(s.velocity,s.velocity)+radius*radius*dot(s.spin,s.spin)/3+
                 gravity*s.position.y);
}

// Strike across a narrow corridor between a horizontally held paddle and the net.
// This is a local event-ordering fixture. It supplies poses independently
// of the engine and tests the opt-in support API against ball::advance.
Trace counter(bool useSupport, int side, int gap, double speed, double spin,
              double height, double push) {
    const double sign=side ? -1 : 1;
    const auto pose = [&](double t) {
        const double half=(gap%2 ? -1 : 1)*.039*(1-2*t/Dt);
        const double c=std::cos(half)*std::sqrt(.5), s=std::sin(half)*std::sqrt(.5);
        PlayerState p;
        p.paddle={.15,height,sign*(.046+.00025*gap+push*(Dt-t))};
        p.rotation={s,-s,c,c};
        return p;
    };
    BallState ball{{.15,height,.0201*sign},{0,0,-sign*speed},{spin,0,0}};
    const double initial=energy(ball);
    const auto end=pose(Dt);
    paddle::Support support;
    int events=0;
    double elapsed=0, work=0;
    while (elapsed<Dt && events<16) {
        const auto dt=Dt-elapsed;
        auto predicted=ball;
        const auto table=advance(predicted,{},dt);
        const auto freeEnd=table.count ? flight(ball,dt) : predicted;
        const auto hit=paddle::sweepFlight(ball,freeEnd,pose(elapsed),end,dt);
        const bool blade=hit.hit && !support.sustained(side,hit);
        if (!blade && !table.count) {
            if (table.exhausted) return {};
            ball=predicted;
            elapsed=Dt;
        } else if (table.count && (!blade || table.contacts[0].seconds<=hit.time)) {
            const auto prefix=std::min(dt,table.contacts[0].seconds+1e-9);
            const auto segment=advance(ball,{},prefix);
            if (!segment.count || segment.exhausted) return {};
            const auto& accepted=segment.contacts[segment.count-1];
            if (useSupport) support.observe(accepted.centre,accepted.normal);
            events+=int(segment.count);
            elapsed+=prefix;
        } else {
            ++events;
            work+=dot(hit.impulse,hit.surfaceVelocity);
            paddle::apply(ball,hit,side,1);
            support.settle(side,hit,ball);
            elapsed+=hit.time;
        }
    }
    return {elapsed>=Dt,events,energy(ball)-initial-work};
}
}

int main() {
    int total=0, failed=0, baseline=0, peak=0;
    double excess=0;
    for (int side : {0,1}) for(int gap=1;gap<=24;++gap)
    for (double speed : {.5,2.,5.,10.,20.,40.})
    for (double spin : {-650.,-150.,0.,150.,650.})
    for (double height : {.87,.91,.924,.931})
    for (double push : {0.,.5,2.,5.,10.}) {
        ++total;
        const auto test=counter(true,side,gap,speed,spin,height,push);
        if (!test.complete || !std::isfinite(test.residual)) ++failed;
        peak=std::max(peak,test.events);
        excess=std::max(excess,test.residual);
        baseline+=!counter(false,side,gap,speed,spin,height,push).complete;
    }
    std::printf("opposed: %d paths, %d limit failures without support, %d with support, "
                "peak %d events, excess energy %.3g J\n",total,baseline,failed,peak,excess);
    return !baseline || failed*10>=baseline || excess>1e-9;
}
