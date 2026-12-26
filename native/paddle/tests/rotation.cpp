#include "paddle/paddle.hpp"
#include <algorithm>
#include <cmath>
#include <cstdio>

int main() {
    using namespace tt;
    // On the front plane, after rotation theta, the gap is
    // x sin(theta) + h cos(theta) - h. The nonzero root is 2 atan(x/h).
    constexpr double h = .026;
    constexpr int cases = 512;
    PlayerState from,to;
    int missed = 0, duplicated = 0;
    double maxError = 0;
    for (int i = 1; i<=cases; ++i) {
        const double angle = i%2 ? .23 : -.23;
        const double theta = angle*i/(cases+1);
        const double x = h*std::tan(theta/2);
        const double time = Dt*i/(cases+1);
        const BallState ball{{x,0,h}};
        to.rotation = {0,std::sin(angle/2),0,std::cos(angle/2)};
        const auto c = paddle::sweep(ball,from,to);
        if (!c.hit) ++missed;
        else maxError = std::max(maxError,std::abs(c.time-time));
        to.rotation = {0,std::sin(theta/4),0,std::cos(theta/4)};
        if (paddle::sweep(ball,from,to).hit) ++duplicated;
    }
    std::printf("rotation: %d missed re-entries, %d false events, max error %.3g s\n",
                missed,duplicated,maxError);
    return missed || duplicated || maxError>2e-9;
}
