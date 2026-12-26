#include "paddle/paddle.hpp"
#include <cmath>
#include <cstdio>
#include <algorithm>
using namespace tt;
int check(double minimum, double span, double tolerance) {
    int misses=0, spurious=0;
    double worst=0;
    for(int i=0;i<512;i++) {
        const double theta=minimum+span*(i+1)/512;
        const double duration=Dt*(.55+.45*(i%23)/23.);
        const double w=(i%2 ? -1 : 1)*theta/duration;
        // g(t) = vx*t*sin(w*t) + h*(cos(w*t)-1), g'(0) = 0.
        // Choose vx to make g(duration) = 0 after a positive excursion.
        const double vx=.026*std::tan(.5*w*duration)/duration;
        BallState ball{{0,0,.026},{vx,0,0}};
        PlayerState bat;
        bat.rotation={0,std::sin(.5*w*Dt),0,std::cos(.5*w*Dt)};
        auto hit=paddle::sweep(ball,{},bat);
        if (!hit.hit) ++misses;
        else worst=std::max(worst,std::abs(hit.time-duration));
        bat.rotation={0,std::sin(.25*w*duration),0,std::cos(.25*w*duration)};
        if(paddle::sweep(ball,{},bat,.5*duration).hit) ++spurious;
    }
    std::printf("tangent turn: %d misses, %d false returns, max error %.3g s\n",misses,spurious,worst);
    return misses || spurious || worst>tolerance;
}

int main() {
    return check(.22,.8,2e-9) || check(.03,.19,2e-7);
}
