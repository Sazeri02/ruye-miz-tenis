#include "paddle/paddle.hpp"
#include <algorithm>
#include <cmath>
#include <cstdio>

int main() {
    using namespace tt;
    int misses = 0;
    double worst = 0, surfaceError = 0;
    for (int i=0; i<512; ++i) {
        const double h = .112+.055*i/512;
        const BallState ball{{0,-h,0}};
        const double sign = i%2 ? 1 : -1;
        PlayerState a,b;
        a.rotation = {0,0,-sign*std::sin(.2),std::cos(.2)};
        b.rotation = {0,0, sign*std::sin(.2),std::cos(.2)};
        const auto c = paddle::sweep(ball,a,b);
        if (!c.hit || c.surface!=paddle::Surface::Handle ||
            paddle::sweep(ball,a,a).hit || paddle::sweep(ball,b,b).hit) ++misses;
        // Solve the first intersection with the generator in the XY plane.
        const double slope = .005/.12;
        const double span = .020+(.013-slope*.066)/std::hypot(1.,slope);
        const double angle = -std::asin(span/h)-std::atan(slope);
        const double t = (angle+.4)*Dt/.8;
        worst = std::max(worst,std::abs(c.time-t));
        const double omega = sign*.8/Dt;
        surfaceError = std::max(surfaceError,std::hypot(c.surfaceVelocity.x+omega*c.point.y,
                                                        c.surfaceVelocity.y-omega*c.point.x));
    }
    std::printf("turning grip: %d misses, worst %.3g s, surface error %.3g m/s\n",
                misses,worst,surfaceError);
    return misses || worst>2e-11 || surfaceError>1e-9;
}
