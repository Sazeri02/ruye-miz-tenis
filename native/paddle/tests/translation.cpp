#include "paddle/paddle.hpp"
#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdio>

// Analytic face crossings with known time, both rubber sides and moving centers.
// Timing is informational, never a pass/fail threshold on a shared host.
int main() {
    using namespace tt;
    constexpr int count = 30000;
    double worst = 0;
    int missed = 0;
    const auto start = std::chrono::steady_clock::now();
    for (int i=0; i<count; ++i) {
        const double t = Dt*(1+i%997)/997.0;
        const double speed = (i%2 ? -1.0 : 1.0)*(1.0+(i%1600)/20.0);
        const double side = speed>0 ? 1 : -1;
        PlayerState a,b;
        a.paddle = {.26,1.1,1.42};
        b.paddle = {.26+1.5*Dt,1.1-3*Dt,1.42+2*Dt};
        const double x = ((i%25)-12)*.004;
        const double y = (((i/25)%25)-12)*.004;
        BallState ball{{.26+x-2*t,1.1+y+3*t,1.42+side*.026+speed*t},
                       {3.5,-6,2-speed}};
        const auto hit = paddle::sweep(ball,a,b);
        if (!hit.hit || std::abs(hit.normal.z-side)>1e-12) ++missed;
        worst = std::max(worst,std::abs(hit.time-t));
    }
    const auto elapsed = std::chrono::steady_clock::now()-start;
    std::printf("%d translations, %d misses, max error %.3g s, %.1f ns/call\n",
        count,missed,worst,std::chrono::duration<double,std::nano>(elapsed).count()/count);
    return missed || worst>2e-10;
}
