#include "paddle/paddle.hpp"
#include <array>
#include <cmath>
#include <cstdio>

int main() {
    using namespace tt;
    const std::array<Quat,5> turns{{{1,0,0,0},{0,1,0,0},{0,0,1,0},
                                   {1,1,0,0},{0,1,1,0}}};
    int hits = 0, differences = 0;
    double worstTime = 0, worstSpeed = 0;
    for (Quat q : turns) {
        for (int i=0; i<36; ++i) {
            const BallState ball{{(i%6-3)*.015,(i/6-3)*.013,.04},{0,0,-12}};
            PlayerState a,b;
            b.rotation = q;
            const auto f = paddle::sweep(ball,a,b);
            b.rotation = {-q.x,-q.y,-q.z,-q.w};
            const auto g = paddle::sweep(ball,a,b);
            hits += int(f.hit);
            const Vec3 v = f.outgoing.velocity, w = g.outgoing.velocity;
            const double dt = std::abs(f.time-g.time);
            const double dv = std::hypot(v.x-w.x,v.y-w.y,v.z-w.z);
            if (dt>worstTime) worstTime = dt;
            if (dv>worstSpeed) worstSpeed = dv;
            if (f.hit!=g.hit || dt!=0 || dv!=0) ++differences;
        }
    }
    std::printf("half turn: %d hits, %d sign-dependent results, max time delta %.9g s, velocity %.9g m/s\n",
                hits,differences,worstTime,worstSpeed);
    return hits==0 || differences>0;
}
