#include "paddle/paddle.hpp"
#include <cstdio>

int main() {
    tt::BallState ball;
    auto& p = ball.position;
    auto& v = ball.velocity;
    while (std::scanf("%lf%lf%lf%lf%lf%lf",&p.x,&p.y,&p.z,&v.x,&v.y,&v.z)==6) {
        const auto c = tt::paddle::sweep(ball,{},{});
        std::printf("%d %.17g %.17g %.17g %.17g\n",
                    c.hit && c.surface==tt::paddle::Surface::Handle,
                    c.time,c.point.x,c.point.y,c.point.z);
    }
    return std::feof(stdin) ? 0 : 1;
}
