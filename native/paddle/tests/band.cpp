#include "paddle/paddle.hpp"
#include <algorithm>
#include <cmath>
#include <cstdio>

int main() {
    using namespace tt;
    constexpr double pi = 3.141592653589793, r = .0181;
    paddle::Equipment gear;
    gear.includeHandle = true;
    double worst = 0;
    int misses = 0;
    for (int i=0; i<12; ++i) {
        // A normal ray toward each of the twelve visible band facets.
        const double theta = (i+.5)*pi/6;
        const double x = r*std::cos(pi/12)*std::sin(theta);
        const double z = r*.73*std::cos(pi/12)*std::cos(theta);
        const double scale = std::hypot(std::sin(theta),std::cos(theta)/.73);
        const double nx = std::sin(theta)/scale, nz = std::cos(theta)/(.73*scale);
        const BallState ball{{x+nx*.07,-.181,z+nz*.07},{-25*nx,0,-25*nz}};
        const auto c = paddle::sweep(ball,{},{},Dt,gear);
        if (!c.hit || c.surface!=paddle::Surface::Handle) ++misses;
        worst = std::max(worst,std::abs(c.time-.002));
    }
    std::printf("grip band: %d misses, max time error %.9g s\n",misses,worst);
    return misses || worst>2e-11;
}
