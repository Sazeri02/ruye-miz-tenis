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
    double worstStep = 0, worstError = 0;
    int missed = 0, wrongSide = 0;
    for (int side : {-1,1}) {
        double last = 0;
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
            // Only axial compression loads the front sponge. The back is
            // fixed anti-spin and both sides meet the same bare wood.
            const auto& face = side>0 ? blade.front : blade.back;
            const double load = std::max(0.,10*std::abs(z)-face.compressionOnset);
            const double rebound = side>0 ? face.restitution*face.lossSpeed /
                std::hypot(face.lossSpeed,load) : face.restitution;
            const double expected = 10*(x*x*blade.rim.restitution+z*z*rebound);
            worstError = std::max(worstError,std::abs(speed-expected));
            if (i) worstStep = std::max(worstStep,std::abs(speed-last));
            last = speed;
        }
    }
    std::printf("rim: %d misses, %d wrong edge labels, largest speed step %.5f m/s, "
                "max rebound error %.3g m/s\n",missed,wrongSide,worstStep,worstError);
    return missed || wrongSide || worstStep>.03 || worstError>1e-8;
}
