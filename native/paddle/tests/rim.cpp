#include "paddle/paddle.hpp"
#include <algorithm>
#include <cmath>
#include <cstdio>

int main() {
    using namespace tt;
    using namespace tt::paddle;
    constexpr int steps = 180;
    constexpr double halfPi = 1.5707963267948966;
    PlayerState still;
    Equipment blade;
    blade.back = antiSpin;
    double worstStep = 0;
    int missed = 0, wrongSide = 0;
    for (int side : {-1,1}) {
        double last = 10*(side>0 ? blade.front : blade.back).restitution;
        // Trace the rounded configuration-space corner at half-degree
        // intervals and continue just onto the wood at a depth of 1 um.
        for (int i=0; i<=steps+1; ++i) {
            const double angle = halfPi*std::min(i,steps)/steps;
            const double x = std::sin(angle), z = side*std::cos(angle);
            const double depth = blade.halfDepth-(i>steps ? 1e-6 : 0.0);
            BallState ball{{blade.halfWidth+.04*x,0,side*depth+.04*z},
                           {-10*x,0,-10*z}};
            const auto c = sweep(ball,still,still,Dt,blade);
            if (!c.hit || std::abs(c.time-.002)>1e-9) ++missed;
            if (i>=steps && c.surface!=Surface::Edge) ++wrongSide;
            const double speed = c.outgoing.velocity.x*x+c.outgoing.velocity.z*z;
            worstStep = std::max(worstStep,std::abs(speed-last));
            last = speed;
        }
    }
    std::printf("rim: %d misses, %d wrong edge labels, largest speed step %.5f m/s\n",
                missed,wrongSide,worstStep);
    return missed || wrongSide || worstStep>.03;
}
