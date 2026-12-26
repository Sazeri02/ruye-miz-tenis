#include "paddle/support.hpp"
#include "ball/solver.hpp"
#include <cstdio>
int main(){
    using namespace tt;
    using namespace tt::ball;
    int excess=0, suppressed=0, accepted=0;
    double peak=0;
    for (double gap: {-1e-8,-1e-7,-1e-6,-1e-5}) for(int i=1;i<=128;++i) {
        paddle::Support support;
        support.observeTable({0,.78,0},{0,1,0},halfWidth,halfLength);
        const double v=i*1e-5;
        BallState b{{0,.78+gap,0},{0,-v,0}};
        paddle::Contact h;
        h.hit=true;h.normal={0,-1,0};h.outgoing=b;
        if(support.settle(0,h,b)){
            ++accepted;
            const double delta=mass*(gravity*(b.position.y-h.outgoing.position.y)+.5*(dot(b.velocity,b.velocity)-v*v));
            excess+=delta>1e-14;
            peak=std::max(peak,delta);
        }
        h.time=Dt*.4;
        suppressed+=support.sustained(0,h);
    }
    std::printf("support projection energy increases %d peak %g J, later events suppressed %d\n",excess,peak,suppressed);
    return excess || suppressed || !accepted || accepted==512;
}
