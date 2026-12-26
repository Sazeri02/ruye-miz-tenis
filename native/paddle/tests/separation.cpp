#include "paddle/paddle.hpp"
#include <algorithm>
#include <cmath>
#include <cstdio>

int main() {
    using namespace tt;
    int falseRecovery=0, missing=0;
    double error=0;
    for (double sign : {-1.,1.}) for (int i=1;i<=128;++i) {
        // Closing blade overtakes a ball moving in the same direction.
        // Its free travel is not an overlap correction.
        PlayerState from,to;
        to.paddle.z=sign*4*Dt;
        const double length=i*1e-5;
        BallState moving{{0,0,sign*(.026+length)},{0,0,sign}};
        const auto hit=paddle::sweep(moving,from,to);
        if (!hit.hit || hit.time<=0 || hit.separation!=0) ++falseRecovery;
        moving.position.z=sign*(.026-length);
        const auto recovery=paddle::sweep(moving,from,to);
        if (!recovery.hit || recovery.time!=0) ++missing;
        error=std::max(error,std::abs(recovery.separation-length));
        moving.position.z=sign*(.006-length);
        const auto inside=paddle::sweep(moving,from,to);
        if (!inside.hit || inside.time!=0) ++missing;
        error=std::max(error,std::abs(inside.separation-(.020+length)));
    }
    std::printf("blade separation: %d false recoveries, %d missed, peak error %.3g m\n",
                falseRecovery,missing,error);
    return falseRecovery || missing || error>1e-12;
}
