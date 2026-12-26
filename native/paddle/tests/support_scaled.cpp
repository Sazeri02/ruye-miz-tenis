#include "paddle/support.hpp"
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <limits>

int main(){
    using namespace tt;
    int missed=0, energy=0, rejected=0;
    double peak=0;
    for (int i=0;i<256;++i) {
        double length=.25+3.*i/255;
        const Vec3 centre{.11,.86,.02};
        paddle::Support s;
        s.observe(centre,{0,0,length});
        BallState b{centre,{.05,.02,-1},{12,0,0}};
        paddle::Contact c;
        c.hit=true;c.normal={0,0,-1};c.outgoing=b;
        if(!s.settle(0,c,b)) ++missed;
        if(std::abs(b.velocity.z)>1.) ++energy;
        peak=std::max(peak,std::abs(b.velocity.z));
    }
    for (double bad : {0.,std::numeric_limits<double>::quiet_NaN(),
                       std::numeric_limits<double>::infinity()}) {
        paddle::Support s;
        s.observe({0,0,.02},{0,0,bad});
        BallState b{{0,0,.02},{0,0,-1}};
        paddle::Contact c;
        c.hit=true;c.normal={0,0,-1};c.outgoing=b;
        if(!s.settle(0,c,b) && b.velocity.z==-1) ++rejected;
    }
    std::printf("scaled support: %d missed %d energy increases %d rejected, max speed %.3g m/s\n",
                missed,energy,rejected,peak);
    return missed||energy||rejected!=3||peak>1e-12;
}
