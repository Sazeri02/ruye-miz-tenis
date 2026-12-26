// Offline probe. Intersect the descending, uninterrupted arc with an
// infinite horizontal surface before checking the finite playing area.
// A negative margin alone cannot rule out subsequent rim contact.
#include "ball/calibration/angles.hpp"
#include <cassert>
#include <cstdio>

using namespace tt::ball;

struct Crossing {
    double time{};
    Vector centre{};
    double side{}, end{};
};

Crossing crossing(State b, const Air& air) {
    constexpr double dt = fixedStep/8;
    constexpr double y = tableY+radius;
    for (int i=0; i<16*tt::Hz; ++i) {
        auto next = flight(b,dt,air);
        if (b.position.y>=y && next.position.y<=y && next.velocity.y<0) {
            double lo = 0, hi = dt;
            for (int j=0; j<36; ++j) {
                const double t = (lo+hi)*.5;
                if (flight(b,t,air).position.y>y) lo = t;
                else hi = t;
            }
            const auto p = flight(b,hi,air).position;
            return {i*dt+hi,p,halfWidth-std::abs(p.x),halfLength-std::abs(p.z)};
        }
        if (next.position.y<tableY && next.velocity.y<0) break;
        b = next;
    }
    return {};
}

void analytic() {
    Air vacuum{};
    vacuum.density = 0;
    for (double sign : {-1.,1.}) for (double vx : {0.,2.,5.})
        for (double vz : {3.,6.,12.}) for (double vy : {-1.,0.,2.}) {
            const State b{{0,1.,-sign},{vx,vy,sign*vz},{}};
            const auto c = crossing(b,vacuum);
            const auto t = (vy+std::sqrt(vy*vy+2*gravity*(1-tableY-radius)))/gravity;
            assert(std::abs(t-c.time)<1e-11);
            assert(std::abs(c.side-(halfWidth-vx*t))<1e-10);
            assert(std::abs(c.end-(halfLength-std::abs(-1+vz*t)))<1e-10);
        }
}

int main(int argc, char**) {
    analytic();
    if (argc>1) return 0;
    State b{};
    double lag{};
    int n;
    while ((n=std::scanf("%lf%lf%lf%lf%lf%lf%lf%lf%lf%lf",
                         &lag,&b.position.x,&b.position.y,&b.position.z,
                         &b.velocity.x,&b.velocity.y,&b.velocity.z,
                         &b.spin.x,&b.spin.y,&b.spin.z))!=EOF) {
        if (n!=10 || !(lag>=0 && lag<=fixedStep) || !detail::valid(b)) return 2;
        for (const auto& m : calibration::variations()) {
            const auto c = crossing(b,m.air);
            std::printf("%.15g %.15g %.15g %.15g %.15g\n",
                        c.time,c.side,c.end,c.centre.x,c.centre.z);
        }
    }
}
