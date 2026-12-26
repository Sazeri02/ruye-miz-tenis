#include "paddle/paddle.hpp"
#include "ball/flight.hpp"
#include <algorithm>
#include <cmath>
#include <cstdio>

int main() {
    using namespace tt;
    using namespace tt::ball;
    int added = 0, misses = 0;
    double peak = 0;
    for (double m : {0.,.17}) for (double side : {-1.,1.}) {
        for (int i=0;i<2048;++i) {
            const double angle = -.78 + .012*(i%128);
            const double closing = .05+.01*(i%1500);
            PlayerState a;
            a.rotation={std::sin(angle*.5),0,0,std::cos(angle*.5)};
            a.paddle={-.15, .966, side*.18};
            const Vec3 n = Vec3{0,-std::sin(angle),std::cos(angle)}*side;
            BallState incoming{a.paddle+n*(.026+closing*.002), Vec3{.5,.0,.0}-n*closing};
            paddle::Equipment e;
            e.effectiveMass=m;
            e.front.grip=e.back.grip=0;
            const auto hit=paddle::sweep(incoming,a,a,Dt,e);
            if(!hit.hit || hit.faceWeight!=1) { ++misses; continue; }
            const double speed=norm(hit.outgoing.spin);
            if(speed>0) ++added;
            peak=std::max(peak,speed);
        }
    }
    std::printf("normal torque: %d misses, %d unintended spins, max %.3g rad/s\n",misses,added,peak);
    return added || misses;
}
