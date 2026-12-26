#include "paddle/support.hpp"
#include "ball/solver.hpp"
#include <cstdio>

int main() {
    using namespace tt;
    using namespace tt::ball;
    int excessive=0, off=0, lost=0;
    for (int axis : {0,1}) for (int sign : {-1,1}) for (int i=1;i<=128;++i) {
        const auto test=[&](double inset,double depth) {
            paddle::Support s;
            s.observeTable({0,.78,0},{0,1,0},halfWidth,halfLength);
            BallState b{{axis ? 0 : sign*(halfWidth-inset),.78-depth,
                         axis ? sign*(halfLength-inset) : 0},{0,-2,0}};
            paddle::Contact c;
            c.hit=true;
            c.normal={0,-1,0};
            c.outgoing=b;
            return s.settle(0,c,b);
        };
        // An old top witness must not pull a centre through the playing
        // surface or act beyond the end line or side line.
        excessive+=test(.01,i*.00025);
        off+=test(-i*.00001,0);
        lost+=!test(i*.00001,5e-7);
    }
    std::printf("table boundary: %d excessive, %d off table, %d lost\n",excessive,off,lost);
    return excessive || off || lost;
}
