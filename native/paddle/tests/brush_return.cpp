#include "paddle/paddle.hpp"
#include <cmath>
#include <cstdio>
#include <algorithm>
using namespace tt;
int main() {
    int misses=0, spurious=0;
    double worst=0;
    for(int i=1;i<=2048;i++) {
        const double angle=i*.0091;
        const double c=std::cos(angle),s=std::sin(angle);
        PlayerState bat;
        bat.rotation={0,std::sin(angle*.5),0,std::cos(angle*.5)};
        bat.paddle={.29,1.08,1.69};
        const auto state=[&](double t, double a, double b) {
            const double x=4*t, z=.026+(a+b*t)*t*t, vz=(2*a+3*b*t)*t;
            return BallState{{bat.paddle.x+c*x+s*z,bat.paddle.y,bat.paddle.z-s*x+c*z},
                             {4*c+s*vz,0,-4*s+c*vz}};
        };
        const double root=Dt*(.25+.7*(i%97)/97);
        const double a=9,b=-a/root;
        const auto start=state(0,a,b);
        const auto hit=paddle::sweepFlight(start,state(Dt,a,b),bat,bat);
        if(!hit.hit || hit.surface!=paddle::Surface::Front) ++misses;
        else worst=std::max(worst,std::abs(hit.time-root));
        if(paddle::sweepFlight(start,state(Dt,a,0),bat,bat).hit) ++spurious;
    }
    std::printf("posed brush: %d misses, %d false events, max time error %.3g s\n",misses,spurious,worst);
    return misses || spurious || worst>1e-9;
}
