#include "paddle/paddle.hpp"
#include <cmath>
#include <cstdio>
#include <algorithm>
#include <initializer_list>
int main() {
    using namespace tt;
    int missed = 0, falseHits = 0;
    double worst = 0;
    for (int i=0; i<128; ++i) {
        for (bool handle : {false,true}) {
            for (double sign : {-1.,1.}) {
                const auto state = [&](double z, double vz){
                    return BallState{{0,handle ? -.181 : 0,sign*(z+.02+(handle?.0181*.73:.006))},
                                     {0,0,vz*sign}};
                };
                const double root = Dt*(.25+.75*(i+1)/128);
                const double a = 2.+.125*i, b = -a/root;
                const auto start = state(0,0);
                const auto end = state((a+b*Dt)*Dt*Dt,(2*a+3*b*Dt)*Dt);
                auto hit = paddle::sweepFlight(start,end,{},{});
                if(!hit.hit || (hit.surface==paddle::Surface::Handle)!=handle) ++missed;
                else worst=std::max(worst,std::abs(hit.time-root));
                const auto clear = state(a*Dt*Dt,2*a*Dt);
                falseHits+=paddle::sweepFlight(start,clear,{},{}).hit;
            }
        }
    }
    std::printf("resting: %d misses, %d false hits, peak time error %.3g s\n",missed,falseHits,worst);
    return missed || falseHits || worst>5e-10;
}
