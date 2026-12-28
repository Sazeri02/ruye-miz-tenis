#include "paddle/paddle.hpp"
#include "centre.hpp"
#include <cmath>
#include <cstdio>

int main() {
    using namespace tt;
    // Synthetic normal crossing from docs/reference/calibration.md. Only
    // the speed magnitudes come from the annotations. The directions,
    // alignment, initial gap and rubber are chosen for the test.
    constexpr double bladeSpeed = 14.2;
    constexpr double incomingSpeed = 5.2;
    constexpr double closing = bladeSpeed+incomingSpeed;
    constexpr double gap = closing*Dt*.5;
    constexpr double expected = (gap-.020)/closing;
    paddle::Equipment gear;
    PlayerState from,to;
    to.paddle.z = bladeSpeed*Dt;
    BallState ball{{0,0,gear.halfDepth+gap},{0,0,-incomingSpeed}};
    const auto c = paddle::sweep(ball,from,to);
    if (!c.hit || std::abs(c.time-expected)>1e-12) return 1;
    const auto event = paddle::apply(ball,c,1,42);
    if (event.kind!=Kind::paddle || event.tick!=42 || event.side!=1) return 2;
    from.paddle.z = bladeSpeed*c.time;
    const auto repeat = paddle::sweep(ball,from,to,Dt-c.time);
    if (repeat.hit) return 3;
    ball.position.z += ball.velocity.z*(Dt-c.time);
    const double clearance = ball.position.z-to.paddle.z-gear.halfDepth-.020;
    const double predicted = centre::rebound(closing)*(Dt-c.time);
    if (std::abs(clearance-predicted)>1e-12) return 4;
    std::printf("reference crossing: one event at %.7f ms, remaining gap %.6f m\n",
                c.time*1000,clearance);
}
