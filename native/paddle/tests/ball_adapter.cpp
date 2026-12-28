#include "paddle/paddle.hpp"
#include "centre.hpp"
#include "ball/flight.hpp"
#include <algorithm>
#include <cmath>
#include <cstdio>

// Optional integration check, compiled once the ball department is present.
int main() {
    using namespace tt;
    int errors = 0;
    double maxY = 0, maxVz = 0;
    PlayerState bat;
    bat.paddle = {.31,1,1.57};
    bat.rotation = {0,1,0,0};
    for (int i=0; i<250; ++i) {
        const double t = Dt*(i+1)/250;
        BallState incoming{bat.paddle,{0,1.2,10.0+i/10.0},{240,30,60}};
        const auto at = ball::flight(incoming,t);
        incoming.position.z = bat.paddle.z-.026-(at.position.z-bat.paddle.z);
        const auto end = ball::flight(incoming,Dt);
        const auto c = paddle::sweepFlight(incoming,end,bat,bat);
        if (!c.hit || c.surface!=paddle::Surface::Front) ++errors;
        maxY = std::max(maxY,std::abs(c.point.y-at.position.y));
        const double expected = -centre::rebound(at.velocity.z);
        maxVz = std::max(maxVz,std::abs(c.outgoing.velocity.z-expected));
    }
    std::printf("ball adapter: %d errors, max Y %.3g m, max speed %.3g m/s\n",
                errors,maxY,maxVz);
    return errors || maxY>1e-7 || maxVz>1e-4;
}
